/** A Word file is a ZIP of XML files. This writes one and reads one, and does nothing else that ZIP can do. */
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';

/** The first day a ZIP can write. A real date would make each printing a different file. */
const FIRST_DAY = 0x21;
const UTF8 = 0x800;
const DEFLATED = 8;

export function zip(files: ReadonlyMap<string, string>): Buffer {
  const bodies: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [path, text] of files) {
    const [name, content] = [Buffer.from(path), Buffer.from(text)];
    const packed = deflateRawSync(content, { level: 9 });
    // The same thirteen numbers go before the content and again in the directory at the end.
    const facts = Buffer.alloc(26);
    [20, UTF8, DEFLATED, 0, FIRST_DAY].forEach((value, index) => facts.writeUInt16LE(value, index * 2));
    [crc32(content), packed.length, content.length].forEach((value, index) => facts.writeUInt32LE(value, 10 + index * 4));
    facts.writeUInt16LE(name.length, 22);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    facts.copy(entry, 6);
    entry.writeUInt32LE(offset, 42);
    directory.push(entry, name);

    const local = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), facts, name, packed]);
    bodies.push(local);
    offset += local.length;
  }
  const index = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.size, 8);
  end.writeUInt16LE(files.size, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...bodies, index, end]);
}

/** The files inside, in the order of the directory. Throws when a file is not what its checksum says. */
export function unzip(archive: Buffer): ReadonlyMap<string, string> {
  const end = archive.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0) throw new Error('This is not a ZIP file');
  const files = new Map<string, string>();
  let at = archive.readUInt32LE(end + 16);
  for (let left = archive.readUInt16LE(end + 10); left > 0; left--) {
    const [crc, packed, nameLength, extra, comment, local] = [archive.readUInt32LE(at + 16), archive.readUInt32LE(at + 20), archive.readUInt16LE(at + 28), archive.readUInt16LE(at + 30), archive.readUInt16LE(at + 32), archive.readUInt32LE(at + 42)];
    const path = archive.toString('utf8', at + 46, at + 46 + nameLength);
    const start = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
    const stored = archive.subarray(start, start + packed);
    const content = archive.readUInt16LE(at + 10) === DEFLATED ? inflateRawSync(stored) : stored;
    if (crc32(content) !== crc) throw new Error(`${path} is damaged`);
    files.set(path, content.toString());
    at += 46 + nameLength + extra + comment;
  }
  return files;
}
