# Fragrance note image catalog

The searchable gallery is at `artifacts/note-images/gallery.html`. Use **All notes** to browse the source inventory, including labels without a usable image. Counts refer to listings with each note, with one occurrence per listing.

The app-ready index is `src/data/note-image-catalog.json`. Its `notes` object maps each normalized label to a display label, common spellings, an optional canonical note, and its match status. When present, `image` is the public WebP path and `imageNote` identifies the pictured subject.

The `photos` object maps those paths to dimensions, creator, original Commons file and license. Display the creator, source link, license and resize/conversion credit wherever the images are reused. Share-alike image derivatives retain the source image's license. [Wikimedia Commons reuse guidance](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia)

- **Direct** means the photograph shows the note's material or recognizable botanical subject.
- **Representative** means an image illustrates the source ingredient, family, regional variant or accord. Keep this label when displaying the photo. For example, cotton fabric illustrates a clean musk impression.
- **Missing** means the catalog entry has no reviewed image. It can still be displayed as a text note.

The assets are optimized WebP files under `public/images/notes/`. The generator in `scripts/fragrance_catalog/prepare_note_images.py` accepts additional exact Commons file titles and writes a candidate index for review. Use `--publish --review <decisions.json>` after reviewing the downloaded images. The decision file has `reject`, `representative`, and `replacements` lists of normalized note keys. The generator needs Python with Pillow installed.
