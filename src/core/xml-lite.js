'use strict';

/**
 * A small, forgiving XML reader. It is only meant for Path of Building build
 * files: elements, attributes, text, comments and CDATA. No namespaces, no
 * DTDs, no external entities.
 */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeEntities(s) {
  if (s.indexOf('&') === -1) return s;
  return s.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, code) => {
    if (code[0] === '#') {
      const hex = code[1] === 'x' || code[1] === 'X';
      const n = parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (!Number.isFinite(n) || n < 0 || n > 0x10ffff) return whole;
      try {
        return String.fromCodePoint(n);
      } catch (_) {
        return whole;
      }
    }
    return Object.prototype.hasOwnProperty.call(ENTITIES, code) ? ENTITIES[code] : whole;
  });
}

function findTagEnd(xml, from) {
  let quote = null;
  for (let i = from; i < xml.length; i++) {
    const c = xml[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '>') {
      return i;
    }
  }
  return -1;
}

const ATTR = /([^\s=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

function parseXml(xml) {
  if (typeof xml !== 'string') throw new TypeError('XML must be a string');
  const root = { name: '#document', attrs: {}, children: [], text: '' };
  const stack = [root];
  const top = () => stack[stack.length - 1];
  const n = xml.length;
  let i = 0;

  while (i < n) {
    const lt = xml.indexOf('<', i);
    if (lt === -1) {
      top().text += decodeEntities(xml.slice(i));
      break;
    }
    if (lt > i) top().text += decodeEntities(xml.slice(i, lt));

    if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt + 4);
      i = end === -1 ? n : end + 3;
      continue;
    }
    if (xml.startsWith('<![CDATA[', lt)) {
      const end = xml.indexOf(']]>', lt + 9);
      top().text += xml.slice(lt + 9, end === -1 ? n : end);
      i = end === -1 ? n : end + 3;
      continue;
    }
    if (xml.startsWith('<?', lt)) {
      const end = xml.indexOf('?>', lt + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }
    if (xml.startsWith('<!', lt)) {
      const end = xml.indexOf('>', lt + 2);
      i = end === -1 ? n : end + 1;
      continue;
    }

    const gt = findTagEnd(xml, lt + 1);
    if (gt === -1) throw new Error('The build file is cut off (a tag never closes).');
    const body = xml.slice(lt + 1, gt);
    i = gt + 1;

    if (body[0] === '/') {
      const name = body.slice(1).trim();
      // Close the nearest open element with this name; ignore strays.
      for (let d = stack.length - 1; d > 0; d--) {
        if (stack[d].name === name) {
          stack.length = d;
          break;
        }
      }
      continue;
    }

    const selfClosing = body.endsWith('/');
    const inner = selfClosing ? body.slice(0, -1) : body;
    const nameMatch = inner.match(/^([^\s/>]+)/);
    if (!nameMatch) continue;
    const node = { name: nameMatch[1], attrs: {}, children: [], text: '' };
    ATTR.lastIndex = 0;
    const attrText = inner.slice(nameMatch[1].length);
    let m;
    while ((m = ATTR.exec(attrText))) {
      node.attrs[m[1]] = decodeEntities(m[2] !== undefined ? m[2] : m[3]);
    }
    top().children.push(node);
    if (!selfClosing) {
      if (stack.length > 200) throw new Error('The build file is nested too deeply.');
      stack.push(node);
    }
  }
  return root;
}

function child(node, name) {
  return node ? node.children.find((c) => c.name === name) || null : null;
}

function children(node, name) {
  return node ? node.children.filter((c) => c.name === name) : [];
}

module.exports = { parseXml, child, children, decodeEntities };
