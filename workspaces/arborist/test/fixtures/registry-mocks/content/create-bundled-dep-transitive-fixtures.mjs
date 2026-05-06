#!/usr/bin/env node
// One-time generator script — run this to produce the committed fixture files:
//   outer.json / outer.min.json / outer/-/outer-1.0.0.tgz
//   unbundled.json / unbundled.min.json / unbundled/-/unbundled-1.0.0.tgz
//
// These support the 'bundled-dep-transitive' reify-cases fixture and the test
// 'bundled dep with non-bundled transitive dep is written to lockfile'.
import { mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createGzip } from 'node:zlib'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Writable } from 'node:stream'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const tarStream = require('../../../../../../node_modules/tar-stream')
const __dirname = dirname(fileURLToPath(import.meta.url))

async function makeTarball (entries) {
  const pack = tarStream.pack()
  const gzip = createGzip()
  const chunks = []
  const out = new Writable({ write (chunk, _enc, cb) { chunks.push(chunk); cb() } })
  pack.pipe(gzip).pipe(out)
  for (const { name, content } of entries) {
    const buf = Buffer.from(content)
    await new Promise((res, rej) =>
      pack.entry({ name: `package/${name}`, size: buf.length }, buf, err => err ? rej(err) : res()))
  }
  pack.finalize()
  return new Promise((res, rej) => {
    out.on('finish', () => res(Buffer.concat(chunks)))
    out.on('error', rej)
  })
}

function hashes (buf) {
  return {
    integrity: 'sha512-' + createHash('sha512').update(buf).digest('base64'),
    shasum: createHash('sha1').update(buf).digest('hex'),
  }
}

function makePackument (pkg, dist) {
  const full = {
    _id: pkg.name,
    name: pkg.name,
    'dist-tags': { latest: pkg.version },
    versions: {
      [pkg.version]: {
        name: pkg.name,
        version: pkg.version,
        ...(pkg.dependencies ? { dependencies: pkg.dependencies } : {}),
        ...(pkg.bundleDependencies ? { bundleDependencies: pkg.bundleDependencies } : {}),
        _id: `${pkg.name}@${pkg.version}`,
        dist: {
          integrity: dist.integrity,
          shasum: dist.shasum,
          tarball: `https://registry.npmjs.org/${pkg.name}/-/${pkg.name}-${pkg.version}.tgz`,
          fileCount: dist.fileCount,
          unpackedSize: dist.unpackedSize,
        },
      },
    },
    time: {
      created: '2024-01-01T00:00:00.000Z',
      [pkg.version]: '2024-01-01T00:00:00.000Z',
      modified: '2024-01-01T00:00:00.000Z',
    },
  }

  const min = {
    name: pkg.name,
    'dist-tags': { latest: pkg.version },
    versions: {
      [pkg.version]: {
        name: pkg.name,
        version: pkg.version,
        dist: full.versions[pkg.version].dist,
      },
    },
    modified: '2024-01-01T00:00:00.000Z',
  }

  return { full, min }
}

const unbundledPkgJson = JSON.stringify({ name: 'unbundled', version: '1.0.0' })
const outerPkgJson = JSON.stringify({
  name: 'outer',
  version: '1.0.0',
  bundleDependencies: ['inner'],
  dependencies: { inner: '*' },
})
const innerPkgJson = JSON.stringify({
  name: 'inner',
  version: '1.0.0',
  dependencies: { unbundled: '*' },
})

const unbundledTgz = await makeTarball([
  { name: 'package.json', content: unbundledPkgJson },
])

const outerTgz = await makeTarball([
  { name: 'package.json', content: outerPkgJson },
  { name: 'node_modules/inner/package.json', content: innerPkgJson },
])

const unbundledHashes = hashes(unbundledTgz)
const outerHashes = hashes(outerTgz)

const { full: unbundledFull, min: unbundledMin } = makePackument(
  { name: 'unbundled', version: '1.0.0' },
  { ...unbundledHashes, fileCount: 1, unpackedSize: unbundledPkgJson.length }
)
const { full: outerFull, min: outerMin } = makePackument(
  { name: 'outer', version: '1.0.0', bundleDependencies: ['inner'], dependencies: { inner: '*' } },
  { ...outerHashes, fileCount: 2, unpackedSize: outerPkgJson.length + innerPkgJson.length }
)

mkdirSync(join(__dirname, 'outer', '-'), { recursive: true })
mkdirSync(join(__dirname, 'unbundled', '-'), { recursive: true })

writeFileSync(join(__dirname, 'outer', '-', 'outer-1.0.0.tgz'), outerTgz)
writeFileSync(join(__dirname, 'unbundled', '-', 'unbundled-1.0.0.tgz'), unbundledTgz)
writeFileSync(join(__dirname, 'outer.json'), JSON.stringify(outerFull, null, 2))
writeFileSync(join(__dirname, 'outer.min.json'), JSON.stringify(outerMin, null, 2))
writeFileSync(join(__dirname, 'unbundled.json'), JSON.stringify(unbundledFull, null, 2))
writeFileSync(join(__dirname, 'unbundled.min.json'), JSON.stringify(unbundledMin, null, 2))

console.log('outer integrity:', outerHashes.integrity)
console.log('outer shasum:', outerHashes.shasum)
console.log('unbundled integrity:', unbundledHashes.integrity)
console.log('unbundled shasum:', unbundledHashes.shasum)
console.log('Done.')
