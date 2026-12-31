"""Build a reproducible Zotero add-on package. Python 3.9+, stdlib only."""
import hashlib
import json
from pathlib import Path
from zipfile import ZIP_STORED, ZipFile, ZipInfo


def bootstrap(root):
    library = (root / 'vendor/pdf-lib.min.js').read_bytes()
    if hashlib.sha256(library).hexdigest() != '0f9a5cad07941f0826586c94e089d89b918c46e5c17cf2d5a3c6f666e3bc694f':
        raise ValueError('Expected the official pdf-lib 1.17.1 bundle')
    wrapper = """function loadPDFLibrary() {
  const exports = {}, module = {exports};
  const console = {warn() {}, log() {}, error() {}};
"""
    return (wrapper + library.decode().split('//# sourceMappingURL=')[0]
            + "\n  return module.exports;\n}\n"
            + (root / 'bridge.js').read_text('utf8') + '\n'
            + (root / 'plugin.js').read_text('utf8')).encode()


def build():
    root = Path(__file__).resolve().parent
    manifest = json.loads((root / 'manifest.json').read_text('utf-8'))
    version = manifest['version']
    dist = root / 'dist'
    dist.mkdir(exist_ok=True)
    dest = dist / f'zotero-freetext-bridge-{version}.xpi'
    with ZipFile(dest, 'w', ZIP_STORED) as out:
        for name in ('manifest.json', 'bootstrap.js', 'icon.svg', 'vendor/NOTICES.txt'):
            entry = ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            data = bootstrap(root) if name == 'bootstrap.js' else (root / name).read_text('utf-8').encode('utf-8')
            out.writestr(entry, data)
    checksum = hashlib.sha256(dest.read_bytes()).hexdigest()
    target = manifest['applications']['zotero']
    update = {
        'version': version,
        'update_link': f"{manifest['homepage_url']}/releases/download/v{version}/{dest.name}",
        'update_hash': 'sha256:' + checksum,
        'applications': {'zotero': {k: target[k] for k in ('strict_min_version', 'strict_max_version')}}
    }
    catalog = {'addons': {target['id']: {'updates': [update]}}}
    (dist / 'update.json').write_bytes((json.dumps(catalog, indent=2) + '\n').encode())
    print(checksum, dest.name)


if __name__ == '__main__':
    build()
