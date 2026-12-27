# Homepage photographs

Keep recover.jpg (cupping), restore.jpg (balm) and perform.jpg (massage)
as originals. They contain PNG data despite their historical names.
The homepage uses the same full frames as WebP in two sizes and falls
back to those paths. The CSS handles the crop and olive treatment.

After replacing an original, regenerate its WebPs before shipping.
From this directory with ImageMagick 7 and WebP support, run

```sh
for photo in recover restore perform; do
  magick "$photo.jpg" -strip -quality 90 -define webp:method=6 "$photo.webp"
  magick "$photo.jpg" -resize 900x -strip -quality 90 -define webp:method=6 "$photo-900.webp"
done
```

Check the intrinsic widths in LandingPage.tsx if the dimensions change.
The original versions are 1536×1024, 1448×1086 and 1448×1086 respectively.
The build serves the checked-in encodings without an image tool dependency.
