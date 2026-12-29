# Block B entrance

Open `Block-B.blend` to edit the portico, lettering, glazed bay, and crown. The model uses metres. The origin is the ground at the centre of the building’s front wall, and the porch projects toward negative X. The runtime anchors it to the existing Block B footprint.

The shallow blue crown and white rail follow [CMRTC’s campus panorama](https://cmrtc.ac.in/vtour/m/index.html). The paired columns, ochre soffit, planting and doorway signs use the [front entrance photograph](https://image-static.collegedunia.com/public/reviewPhotos/1166010/1000161113.jpg) as visual reference. Dimensions are estimates fitted to the current campus map. The CMR lettering on the porch is a simplified marker.

The painted surfaces use a packed normal map derived from Amal Kumar’s [Painted Plaster Wall](https://polyhaven.com/a/painted_plaster_wall), released under CC0. The editable mesh objects retain their small bevels as modifiers.

## Export an edit

Save the Blender file, then run this from the repository root with Blender 4.5 or compatible on your path.

```bash
blender --background design/block-b/Block-B.blend --python-exit-code 1 --python design/block-b/export.py
```

The export writes the playable asset to `public/game/architecture/block-b.glb`. Launch `npm run dev`, open `/play`, then walk from the main drive through the centre of the porch to the CodeOholics desk. The collision boxes and planting are defined in `src/game/campus.ts`. If you move a column base or change the doorway width, update the corresponding collision geometry there.
