"""Takes the measurement data and small pictures out of a saved photo: python3 unpack.py photo.jpg folder"""
import json, os, sys

data, out = open(sys.argv[1], 'rb').read(), sys.argv[2]
os.makedirs(out, exist_ok=True)
at, meta, pictures = 2, None, b''
while data[at] == 0xff and data[at + 1] != 0xda:
    size = int.from_bytes(data[at + 2:at + 4], 'big')
    body = data[at + 4:at + 2 + size]
    if data[at + 1] == 0xfe:
        if body.startswith(b'ARR'):
            pictures += body[3:]
        elif body.startswith(b'{'):
            meta = json.loads(body.decode())
    at += 2 + size
if not meta:
    sys.exit('No measurement data in this photo')
json.dump(meta, open(os.path.join(out, 'meta.json'), 'w'))
at = 0
for i, p in enumerate(meta.get('pictures', [])):
    open(os.path.join(out, f'{i:02}.jpg'), 'wb').write(pictures[at:at + p['bytes']])
    at += p['bytes']
print(len(meta.get('pictures', [])), 'pictures,', at, 'of', len(pictures), 'bytes used')
