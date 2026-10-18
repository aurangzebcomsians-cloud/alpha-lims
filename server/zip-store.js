'use strict';
// Minimal ZIP writer (method 0 = stored, no compression, no dependencies). Entries are read lazily so memory stays at one file.
const zlib = require('zlib');

const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const dosTime = (d) => ({ time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: (((d.getFullYear() < 1980 ? 1980 : d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() });

// entries: [{ name, read: () => Buffer, date?: Date }]; write(chunk) receives Buffers. Returns { files, bytes }.
function writeZip(entries, write) {
  const central = [];
  let offset = 0, files = 0;
  const out = (b) => { write(b); offset += b.length; };
  for (const e of entries) {
    const data = e.read();
    const name = Buffer.from(e.name, 'utf8');
    const { time, date } = dosTime(e.date instanceof Date && !Number.isNaN(e.date.getTime()) ? e.date : new Date());
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(0, 8); lh.writeUInt16LE(time, 10); lh.writeUInt16LE(date, 12);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    const start = offset;
    out(lh); out(name); out(data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(0, 10); ch.writeUInt16LE(time, 12); ch.writeUInt16LE(date, 14);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(start, 42);
    central.push(Buffer.concat([ch, name]));
    files++;
  }
  const cdStart = offset;
  for (const c of central) out(c);
  const cdSize = offset - cdStart;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files, 8); end.writeUInt16LE(files, 10); end.writeUInt32LE(cdSize, 12); end.writeUInt32LE(cdStart, 16);
  out(end);
  return { files, bytes: offset };
}
// unique, safe entry names inside the archive: "Category/file name"
function entryName(folder, name, used) {
  const clean = (s) => String(s || '').replace(/[\\/:*?"<>|\0]/g, '_').trim().replace(/^\.+$/, '_') || 'file';
  const base = clean(name), dir = folder ? clean(folder) + '/' : '';
  let n = dir + base, i = 2;
  while (used.has(n.toLowerCase())) { const dot = base.lastIndexOf('.'); n = dir + (dot > 0 ? `${base.slice(0, dot)} (${i})${base.slice(dot)}` : `${base} (${i})`); i++; }
  used.add(n.toLowerCase());
  return n;
}
module.exports = { writeZip, entryName, crc32 };
