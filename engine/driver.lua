-- Rook <-> Path of Building (PoE2): the Lua side of the engine.
--
-- Run by LuaJIT (engine/win/luajit.exe) with the working directory set to
-- engine/pob/src, Rook's own copy of Path of Building's calculation code;
-- never the player's own install.  Reads one JSON object per line on stdin,
-- writes one JSON object per line on stdout.  Everything Path of Building
-- prints goes to stderr, so stdout holds only protocol lines.  It opens no
-- connection and writes no file.  The Node side is src/main/pob-engine.js.
--
--   {"id":1,"cmd":"load","xml":"<PathOfBuilding2>...","worn":[{"slot":"Gloves","item":"..."}]}
--        -> {"id":1,"ok":true,"passives":88,"skillGroups":6,"mainSkill":"Lightning Arrow",...}
--   {"id":2,"cmd":"compare","item":"Item Class: Gloves\n...","slot":"Gloves"}
--        -> {"id":2,"ok":true,"slot":"Gloves","before":{...},"after":{...}}
--   also: ping, stats, quit

local stdout = io.stdout
local stderr = io.stderr
local t0 = os.clock()

-- 1. Keep stdout clean.
print = function(...)
	local n = select("#", ...)
	local parts = {}
	for i = 1, n do parts[i] = tostring((select(i, ...))) end
	stderr:write(table.concat(parts, "\t"), "\n")
end

-- 2. lua-utf8 is a C module (lua-utf8.dll in Path of Building's runtime on
--    Windows).  Where it is missing, a byte-wise stand-in is enough: it is
--    only used for text boxes and number formatting, not for calculations.
if not pcall(require, "lua-utf8") then
	package.preload["lua-utf8"] = function()
		local u = {}
		for k, v in pairs(string) do u[k] = v end
		function u.next(s, i, n)
			local j = (i or 0) + (n or 1)
			if j < 1 or j > #s then return nil end
			return j
		end
		return u
	end
end

-- 3. Start Path of Building through its own HeadlessWrapper.lua.  The wrapper
--    begins with a "#@" line, and would wait on stdin if start-up failed, so
--    it is loaded as text and io.read is disabled while it runs.
local function readFile(path)
	local f = assert(io.open(path, "rb"))
	local s = f:read("*a")
	f:close()
	return s
end
local wrapper = readFile("HeadlessWrapper.lua"):gsub("^#[^\n]*", "")
-- Headless PoB reports its script path as "", which puts Settings.xml and
-- Builds/ at "/" (the root of the drive).  "." keeps them inside Rook's
-- private copy; the player's own Path of Building folder is never touched.
function ROOK_AFTER_DEF()
	function GetScriptPath() return "." end
	function GetRuntimePath() return "." end
end
-- Path of Building also builds two catalogues for its own item browser: every
-- unique, and a set of example rares.  The uniques are kept (a copied unique
-- is read against them); the example rares are never looked at here, and
-- skipping them saves memory and start-up time.
function ROOK_BEFORE_FRAME()
	if data and data.rares then data.rares = { } end
end
wrapper = wrapper:gsub('dofile%("_SimpleGraphic%.def%.lua"%)', "%0 ROOK_AFTER_DEF()", 1)
wrapper = wrapper:gsub('runCallback%("OnInit"%)', "%0 ROOK_BEFORE_FRAME()", 1)
local chunk = assert(loadstring(wrapper, "@HeadlessWrapper.lua"))
local realRead = io.read
io.read = function()
	-- The wrapper only reads input after a failed start; pass on PoB's own message.
	error("Path of Building did not start: " .. tostring(__mainObject__ and __mainObject__.promptMsg), 0)
end
local started, startErr = pcall(chunk)
io.read = realRead

local json = require("dkjson")
local function send(obj)
	stdout:write(json.encode(obj), "\n")
	stdout:flush()
end

local launch = __mainObject__
-- Run from a checkout PoB is in "dev mode" (no update checks: wanted), where
-- it also auto-saves the open build to Builds/~~temp~~.xml whenever another
-- is loaded.  Rook keeps builds in memory only.
if launch and launch.main then launch.main.disableDevAutoSave = true end
if not started or not build or (launch and launch.promptMsg) then
	send({ ready = false, error = tostring(startErr or (launch and launch.promptMsg) or "no build mode") })
	os.exit(1)
end

-- 4. What Rook reads.  Names are Path of Building's own output keys.
local WANTED = {
	"Life", "Mana", "Spirit", "EnergyShield", "Armour", "Evasion",
	"FireResist", "ColdResist", "LightningResist", "ChaosResist",
	"TotalEHP", "TotalDPS", "TotalDotDPS", "CombinedDPS", "FullDPS",
}
local function pick(output)
	local res = {}
	if not output then return res end
	for _, key in ipairs(WANTED) do
		local v = output[key]
		if type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge then
			res[key] = v
		end
	end
	return res
end
local function mainSkillName()
	local env = build.calcsTab and build.calcsTab.mainEnv
	local skill = env and env.player and env.player.mainSkill
	return skill and skill.activeEffect and skill.activeEffect.grantedEffect and skill.activeEffect.grantedEffect.name or nil
end
local function frame()
	runCallback("OnFrame")
	if launch.promptMsg then
		local msg = launch.promptMsg
		launch.promptMsg = nil
		error(msg, 0)
	end
end
local function stats()
	return pick(build.calcsTab.mainOutput), mainSkillName()
end
local function parseItem(raw)
	local item = new("Item"):Item(raw)
	if not item.base then error("Path of Building could not read that item (unknown base type)", 0) end
	return item
end
local function equip(raw, slot)
	local item = parseItem(raw)
	if not build.itemsTab.slots[slot] then error("no such slot: " .. tostring(slot), 0) end
	build.itemsTab:AddItem(item, true)
	build.itemsTab.slots[slot]:SetSelItemId(item.id)
end

-- Memory: a full clean-up after every build read, and after a comparison only
-- once the comparisons have left a fair heap of rubbish (a full clean-up
-- takes about a fifth of a second, a comparison a hundredth).
local tidyAbove = math.huge
local function tidy(always)
	if always or collectgarbage("count") > tidyAbove then
		collectgarbage("collect")
		tidyAbove = collectgarbage("count") + 30 * 1024
	end
end

local commands = {}

function commands.ping()
	return { version = launch.versionNumber, treeVersion = latestTreeVersion, luaKB = collectgarbage("count") }
end

-- Take a build as Path of Building saved it.  "worn" is what the player has
-- told Rook they wear instead of what the file says: put on here too, so the
-- numbers are for the character as it is.
function commands.load(msg)
	loadBuildFromXML(msg.xml, "Rook")
	frame()
	if type(msg.worn) == "table" and #msg.worn > 0 then
		for _, w in ipairs(msg.worn) do equip(w.item, w.slot) end
		build.itemsTab:PopulateSlots()
		build.buildFlag = true
		frame()
	end
	local groups = 0
	for _, group in ipairs(build.skillsTab.socketGroupList or {}) do
		if group.enabled ~= false and group.gemList and #group.gemList > 0 then groups = groups + 1 end
	end
	local s, skill = stats()
	tidy(true)
	return { stats = s, mainSkill = skill, level = build.characterLevel,
		class = build.spec and build.spec.curClassName,
		passives = build.spec and build.spec:CountAllocNodes() or 0, skillGroups = groups }
end

function commands.stats()
	local s, skill = stats()
	return { stats = s, mainSkill = skill }
end

-- What would the numbers be with this item in that slot?  The build is not
-- changed.  This is the calculator Path of Building's own item tooltips use.
function commands.compare(msg)
	local item = parseItem(msg.item)
	local slot = msg.slot or item:GetPrimarySlot()
	if not build.itemsTab.slots[slot] then error("no such slot: " .. tostring(slot), 0) end
	local calcFunc, base = build.calcsTab:GetMiscCalculator()
	local after = calcFunc({ repSlotName = slot, repItem = item }, true)
	local res = { slot = slot, before = pick(base), after = pick(after), mainSkill = mainSkillName() }
	tidy(false)
	return res
end

collectgarbage("collect")
send({ ready = true, startSeconds = os.clock() - t0, version = launch.versionNumber, treeVersion = latestTreeVersion })

for line in io.lines() do
	if line ~= "" then
		local msg = json.decode(line)
		if type(msg) ~= "table" then
			send({ ok = false, error = "not a JSON object" })
		elseif msg.cmd == "quit" then
			send({ id = msg.id, ok = true })
			break
		else
			local fn = commands[msg.cmd]
			local c0 = os.clock()
			local ok, res
			if fn then
				ok, res = xpcall(function() return fn(msg) end, function(e)
					stderr:write(debug.traceback(tostring(e), 2), "\n")
					return tostring(e)
				end)
			else
				ok, res = false, "unknown command " .. tostring(msg.cmd)
			end
			if ok then
				res.id, res.ok, res.luaSeconds = msg.id, true, os.clock() - c0
				send(res)
			else
				send({ id = msg.id, ok = false, error = res })
			end
		end
	end
end
