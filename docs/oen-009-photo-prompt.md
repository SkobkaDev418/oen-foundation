# OEN-009 «Из-за стены» — фотофиксация

Статус: **прикреплено**.

Файл: `assets/evidence/oen-009-photo.jpg` (сгенерирован в Gemini, 1128×1400, JPEG).
В `data/entities.json` у OEN-009 указано `available: true`; снимок показывается с 3-го допуска и приложен к досье.

## Промт для Gemini (English)

```text
A realistic recovered evidence photograph taken with a harsh on-camera flash in a dim, damp concrete utility corridor. A very tall, emaciated adult humanoid about 2.6 meters tall peeks out from behind the corner of a wall on the right: only its elongated bald head, one thin shoulder, part of a stained grey work shirt, and one long-fingered hand are visible. Its pale grey skin looks clammy; its face is too long, with small dark eyes reflecting the flash and an unnaturally wide smile showing too many teeth. It stares directly into the camera. The corridor is grey-green and weathered, with peeling paint, exposed pipes, a closed metal door, tangled cables, puddles and dust. Direct flash blows out the face and casts hard black shadows; 35mm film grain, low-light color noise, slight motion blur, muted desaturated colors, candid handheld snapshot, documentary horror realism, unsettling but not gory. Vertical 4:5 composition. No text, no captions, no watermark, no logos.
```

## Negative prompt

```text
text, caption, watermark, logo, readable signs, cartoon, anime, illustration, painting, 3D render, CGI, bright daylight, studio lighting, cheerful colors, extra people, multiple creatures, blood, gore, weapons, full body visible, creature standing in the open, extra heads, mutated limbs, claws, horns, tentacles, child
```

## Пожелания к результату

- вертикальный кадр **4:5**, реалистичная фотография, не рисунок и не 3D-рендер;
- сущность должна **выглядывать из-за стены** — видна только часть головы, плеча и руки;
- вспышка направлена в лицо, поэтому лицо пересвечено, а фон уходит в жёсткие тени;
- без текста, подписей, водяных знаков, логотипов и следов SCP Foundation;
- без крови и расчленения: страх должен быть в улыбке и взгляде, а не в гороре.

Если Gemini добавит надписи или сделает картинку слишком «мультяшной», перегенерируйте с тем же промтом или попросите убрать текст.

Чтобы заменить снимок, положите новый файл по тому же пути и проверьте размеры/формат. При использовании другого имени измените `src` в `data/entities.json`.
