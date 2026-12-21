# OEN-010 «Тёплый друг» — промты для трёх фотофиксаций

Статус: **загружены и обработаны VHS-эффектом** (PLAY / SP / OEN-010 / дата-время).

Файлы-назначения:
- `assets/evidence/oen-010-exterior.jpg` — гигантский завод снаружи;
- `assets/evidence/oen-010-interior.jpg` — современный бесконечный третий цех;
- `assets/evidence/oen-010-mascot.jpg` — главный зал с маскотом Тёпышем.

В `data/entities.json` все три изображения отмечены как `available: true`; на сайте они открываются с допуска 3.

## Общий стиль

OEN-010 — гигантский советский завод мягких игрушек «Тёплый друг» в закрытом городе **Кедровый-7**. Снаружи он почти не повреждён и выглядит так, будто рабочие вышли вчера. Внутри — современные яркие цеха с импортным оборудованием, но по показаниям выживших пространство уходит в бесконечность.

Палитра: мятно-зелёные, кремовые и белые поверхности, красные и жёлтые акценты, сине-фиолетовый маскот. Это оригинальный мир: маскот **Тёпыш** придуман для проекта и не является Хагги Вагги (Huggy Wuggy) или другим персонажем Poppy Playtime.

Формат: **вертикальный 4:5**, реалистичная фотография, не рисунок и не 3D-рендер.

## 1. Гигантский завод в закрытом городе

```text
A realistic analog documentary photograph of a colossal, well-preserved Soviet-era soft toy factory in a secret closed city, overcast late autumn. The main building is at least six stories high and occupies an entire city block: huge brick and concrete factory halls, rows of clean tall windows, giant loading gates, pipes and ventilation towers. The facade is almost pristine, with fresh paint, working exterior lamps and a huge clean-looking sign with large Cyrillic letters reading "ТЁПЛЫЙ ДРУГ" and smaller text "ФАБРИКА МЯГКИХ ИГРУШЕК". Above the main entrance is a giant mosaic of a smiling blue-violet plush bear mascot. A wide visitor entrance with turnstiles, empty parking lot, neat asphalt, fence and a checkpoint; behind the factory are closed-city apartment blocks and a dark pine forest. It looks as if the shift ended yesterday. No people, no vehicles, no modern glass skyscrapers. Vertical 4:5 composition, 1990s documentary realism, 35mm film grain, muted colors, soft overcast light, slightly dirty lens, no watermarks, no captions, no logos.
```

Негативный промт:

```text
cartoon, anime, illustration, 3D render, CGI, ruined factory, peeling paint, broken windows, decay, overgrowth, small single-story factory, bright cheerful colors, sunny blue sky, people, children, cars, modern cars, graffiti, blood, gore, text overlay, caption, watermark, logo, extra letters, distorted Cyrillic
```

## 2. Современный бесконечный третий цех

```text
A realistic photograph inside the deserted third workshop of a colossal closed-city toy factory. The interior looks modern and well-preserved: clean white and mint-green walls with red trim, polished floors, glass partitions, bright ceiling lights, automated conveyor belts, white robotic assembly arms, stainless steel parts, Japanese and German control panels, stacks of colorful synthetic fabric and rows of half-finished plush bears and tall dolls. The hall is impossibly long: repeating rows of machines, arches and pillars recede into a dark vanishing point, making the interior feel far larger than the building outside. Modern and pristine, with only subtle gray-pink fibrous growth in one sealed corner. No people, no dust, no decay. Vertical 4:5 composition, 1990s documentary or evidence photography with a modern retro-futuristic factory look, analog film grain, cool fluorescent light mixed with warm orange toy parts, unsettling but not gory, no watermarks, no captions, no logos.
```

Негативный промт:

```text
cartoon, anime, illustration, 3D render, CGI, ruined factory, peeling paint, broken windows, decay, rust, dust, small single room, short corridor, dim antique factory, people, children, blood, gore, weapons, text overlay, caption, watermark, logo, mutated animals, extra heads, duplicated toys
```

## 3. Главный зал и маскот Тёпыш

```text
A realistic wide-angle archival photograph of the main hall of the gigantic, well-preserved Soviet toy factory "ТЁПЛЫЙ ДРУГ" in a closed city. The hall is vast and modern: a high ceiling, glass panels, rows of columns, clean polished floor, bright red-yellow-mint wall panels, a faded mural of toy characters, a welcome desk and closed gift-shop shelves. Near the entrance to the main hall stands a 3.4-meter-tall blue-violet plush bear mascot Tepysh: round bear ears, cream muzzle, very long arms, an unnaturally wide stitched smile, large amber glass eyes with one cracked, patched fabric, dark stains, and a yellow neckerchief. It stands upright with its arms slightly raised, as if welcoming visitors; the scale of the hall makes it look small. Cold dim light, slight film grain, subtle VHS feel, original character, no people, no children. Vertical 4:5 composition, realistic analog documentary photography, no watermarks, no captions, no logos.
```

Негативный промт:

```text
Poppy Playtime, Huggy Wuggy, existing copyrighted toy mascot, blue furry monster with red lips, cartoon, anime, illustration, 3D render, CGI, small empty room, ruined mall, bright cheerful lighting, people, children, blood, gore, weapons, text overlay, caption, watermark, logo, extra arms, deformed hands, duplicate mascot
```

## Технические пожелания

- Вертикальный кадр **4:5** для всех трёх изображений.
- На первом кадре важно передать **гигантский масштаб**: завод как отдельный квартал, закрытый город, въездная будка. Фасад должен выглядеть ухоженным и почти рабочим, а не разрушенным.
- На втором кадре — **современный** цех с импортным оборудованием и эффект бесконечности: ряды станков, арок и света, уходящего в темноту.
- На третьем — огромный современный главный зал и маскот **Тёпыш** у входа.
- Маскот должен напоминать Хагги Вагги только жанром (высокий плюшевый зверь с длинными руками и широкой улыбкой), но быть оригинальным: медведь с круглыми ушами, сине-фиолетовой шерстью, жёлтым шарфом и янтарными глазами.
- На вывеске — **«ТЁПЛЫЙ ДРУГ»**; если Gemini исказит кириллицу, лучше перегенерировать кадр, чем оставлять нечитаемые буквы.
- Без текстовых плашек, водяных знаков и логотипов.
- Без крови и расчленения.
- Прислать оригиналы JPG/PNG, не скриншоты превью.
