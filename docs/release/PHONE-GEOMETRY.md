# Phone geometry readiness

Status recorded 2026-12-10 from the phone profiles in `data/phones` and the groups in `data/release/devices.ts`. The tests `tests/launch-catalog.test.ts` and `tests/launch-geometry.test.ts` check the launch set.

## What decides whether a phone can be exported

- `dimension-verified`: the dimensions come from documented manufacturer sources. Files can be exported once the phone's group is released.
- `demonstration`: at least part of the geometry is estimated. The phone can be shown and designed for, but files stay blocked until the owner approves that phone. Reaching a funding stage does not change this.
- **No phone has been test-printed and fitted.** "Verified" means checked against drawings only.

## The 30-phone goal is not met yet

Of the 32 preview and launch phones, 26 are dimension-verified (all iPhones). The 6 Samsung phones are estimated, so 26 phones can export today. Reaching 30 needs at least 4 more phones verified or approved by the owner. The Galaxy S25 Ultra is the closest: its camera already comes from Samsung's 1:1 drawing, and its buttons and ports are still estimated.

## Rigid materials

PETG and PLA cases use a lip that the phone is pushed past. On thin phones or thick walls the default lip would overstrain the walls, so the automatic lip overhang is reduced there. The iPhone Air is the extreme case: in PLA its lip gets too small for dependable retention. The strain figures are a simplified model with indicative material values and need test prints.

## Preview (12, stage 0)

| Model | Id | Verification | Body | Camera | Buttons | Ports | Physical test |
|---|---|---|---|---|---|---|---|
| Apple iPhone 17 Pro Max | `apple-iphone-17-pro-max` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 17 Pro | `apple-iphone-17-pro` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 17 | `apple-iphone-17` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone Air | `apple-iphone-air` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 16 Pro Max | `apple-iphone-16-pro-max` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 16 Pro | `apple-iphone-16-pro` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 16 | `apple-iphone-16` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 15 Pro | `apple-iphone-15-pro` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 15 | `apple-iphone-15` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 14 | `apple-iphone-14` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Samsung Galaxy S26 Ultra | `samsung-galaxy-s26-ultra` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy S25 Ultra | `samsung-galaxy-s25-ultra` | demonstration | published-spec | official-drawing | estimated | estimated | none |

## Launch (20 more, stage 1)

| Model | Id | Verification | Body | Camera | Buttons | Ports | Physical test |
|---|---|---|---|---|---|---|---|
| Apple iPhone 16 Plus | `apple-iphone-16-plus` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 16e | `apple-iphone-16e` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 15 Pro Max | `apple-iphone-15-pro-max` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 15 Plus | `apple-iphone-15-plus` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 14 Pro Max | `apple-iphone-14-pro-max` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 14 Pro | `apple-iphone-14-pro` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 14 Plus | `apple-iphone-14-plus` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 13 Pro Max | `apple-iphone-13-pro-max` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 13 Pro | `apple-iphone-13-pro` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 13 | `apple-iphone-13` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 13 mini | `apple-iphone-13-mini` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 12 Pro Max | `apple-iphone-12-pro-max` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 12 Pro | `apple-iphone-12-pro` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 12 | `apple-iphone-12` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone 12 mini | `apple-iphone-12-mini` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Apple iPhone SE (2nd/3rd gen) | `apple-iphone-se-3` | dimension-verified | official-drawing | official-drawing | official-drawing | official-drawing | none |
| Samsung Galaxy S26+ | `samsung-galaxy-s26-plus` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy S26 | `samsung-galaxy-s26` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy S25+ | `samsung-galaxy-s25-plus` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy S25 | `samsung-galaxy-s25` | demonstration | published-spec | estimated | estimated | estimated | none |

## Stage 2 (20)

| Model | Id | Verification | Body | Camera | Buttons | Ports | Physical test |
|---|---|---|---|---|---|---|---|
| Samsung Galaxy S25 Edge | `samsung-galaxy-s25-edge` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy S25 FE | `samsung-galaxy-s25-fe` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy S26 FE | `samsung-galaxy-s26-fe` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy S24 Ultra | `samsung-galaxy-s24-ultra` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy S24+ | `samsung-galaxy-s24-plus` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy S24 | `samsung-galaxy-s24` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy S24 FE | `samsung-galaxy-s24-fe` | demonstration | published-spec | estimated | estimated | estimated | none |
| Google Pixel 10 Pro XL | `google-pixel-10-pro-xl` | demonstration | published-spec | estimated | estimated | estimated | none |
| Google Pixel 10 Pro | `google-pixel-10-pro` | demonstration | published-spec | estimated | estimated | estimated | none |
| Google Pixel 10 | `google-pixel-10` | demonstration | published-spec | estimated | estimated | estimated | none |
| Google Pixel 9 Pro XL | `google-pixel-9-pro-xl` | demonstration | published-spec | estimated | estimated | estimated | none |
| Google Pixel 9 Pro | `google-pixel-9-pro` | demonstration | published-spec | estimated | estimated | estimated | none |
| Google Pixel 9 | `google-pixel-9` | demonstration | published-spec | estimated | estimated | estimated | none |
| Google Pixel 9a | `google-pixel-9a` | demonstration | published-spec | estimated | estimated | estimated | none |
| Apple iPhone 11 Pro Max | `apple-iphone-11-pro-max` | demonstration | published-spec | estimated | estimated | estimated | none |
| Apple iPhone 11 Pro | `apple-iphone-11-pro` | demonstration | published-spec | estimated | estimated | estimated | none |
| Apple iPhone 11 | `apple-iphone-11` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy S23 Ultra | `samsung-galaxy-s23-ultra` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy S23+ | `samsung-galaxy-s23-plus` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy S23 | `samsung-galaxy-s23` | demonstration | published-spec | estimated | estimated | estimated | none |

## Stage 5 (20)

| Model | Id | Verification | Body | Camera | Buttons | Ports | Physical test |
|---|---|---|---|---|---|---|---|
| Samsung Galaxy S23 FE | `samsung-galaxy-s23-fe` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy S22 Ultra | `samsung-galaxy-s22-ultra` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy S22+ | `samsung-galaxy-s22-plus` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy S22 | `samsung-galaxy-s22` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy A56 | `samsung-galaxy-a56` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy A36 | `samsung-galaxy-a36` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy A55 | `samsung-galaxy-a55` | demonstration | published-spec | estimated | estimated | estimated | none |
| Samsung Galaxy A35 | `samsung-galaxy-a35` | demonstration | published-spec | estimated | estimated | estimated | none |
| Google Pixel 8 Pro | `google-pixel-8-pro` | demonstration | published-spec | estimated | estimated | estimated | none |
| Google Pixel 8 | `google-pixel-8` | demonstration | published-spec | estimated | estimated | estimated | none |
| Google Pixel 8a | `google-pixel-8a` | demonstration | published-spec | estimated | estimated | estimated | none |
| Xiaomi 15 Ultra | `xiaomi-15-ultra` | demonstration | published-spec | estimated | estimated | estimated | none |
| Xiaomi 15 | `xiaomi-15` | demonstration | published-spec | estimated | estimated | estimated | none |
| Xiaomi 14 Ultra | `xiaomi-14-ultra` | demonstration | published-spec | estimated | estimated | estimated | none |
| Xiaomi 14T Pro | `xiaomi-14t-pro` | demonstration | published-spec | estimated | estimated | estimated | none |
| Xiaomi 14T | `xiaomi-14t` | demonstration | published-spec | estimated | estimated | estimated | none |
| Xiaomi 14 | `xiaomi-14` | demonstration | published-spec | estimated | estimated | estimated | none |
| OnePlus 13 | `oneplus-13` | demonstration | published-spec | estimated | estimated | estimated | none |
| OnePlus 13R | `oneplus-13r` | demonstration | published-spec | estimated | estimated | estimated | none |
| OnePlus 12 | `oneplus-12` | demonstration | published-spec | estimated | estimated | estimated | none |
