# Dataset lineage

Created 2026-11-25T17:32:47 (config c4eb36ab54).

Split method: Per-version grouped split: each version folder is split on its own into blocks of 25 consecutive files (smaller blocks for three/three_v4, two/two_v3, so they can still be split three ways). Blocks are dealt out to train, validation and test in the target proportions, with at least one block of every version in each split. The same people can appear in train and test, so the test score is optimistic for new users; the live user test covers that.

Image sources:
- Kaggle: <dataset name>, <link>, licence <...>  (fist_v1, one_v1, ...)
- Own webcam photos, taken by the author, Nov 2026  (thumbs_up)

| Kiosk class | Source labels | Train | Val | Test | Total |
|---|---|---|---|---|---|
| thumbs_up | thumbs_up | 700 | 150 | 150 | 1000 |
| thumbs_down | thumbs_down, down | 700 | 158 | 142 | 1000 |
| fist | fist | 700 | 150 | 150 | 1000 |
| palm | palm | 699 | 150 | 151 | 1000 |
| one | one | 700 | 150 | 150 | 1000 |
| two | two | 693 | 154 | 153 | 1000 |
| three | three | 764 | 118 | 118 | 1000 |
| four | four | 697 | 150 | 153 | 1000 |
| **Total** | | 5653 | 1180 | 1167 | 8000 |

| Kiosk class | Substitution note |
|---|---|
| thumbs_up | Thumb raised, other fingers closed. |
| thumbs_down | Thumb pointing down, other fingers closed. |
| fist | Closed fist. |
| palm | Open palm, fingers spread. Sent to the kiosk as open_palm. |
| one | Index finger raised (number 1). |
| two | Index and middle finger raised (number 2). Sent to the kiosk as peace. |
| three | Number 3: three fingers raised, plus three_v5 where the thumb and index finger touch and the other three fingers are raised. |
| four | Four fingers raised (number 4). four_v3 removed during data cleaning: 50x50 px near-identical frames from one dim room. |

| Version folder | Train | Val | Test |
|---|---|---|---|
| fist/fist_v1 | 234 | 50 | 50 |
| fist/fist_v2 | 233 | 50 | 50 |
| fist/fist_v3 | 233 | 50 | 50 |
| four/four_v1 | 347 | 75 | 75 |
| four/four_v2 | 350 | 75 | 78 |
| one/one_v1 | 350 | 75 | 75 |
| one/one_v2 | 350 | 75 | 75 |
| palm/palm_v1 | 375 | 75 | 76 |
| palm/palm_v2 | 324 | 75 | 75 |
| three/three_v1 | 175 | 25 | 33 |
| three/three_v2 | 175 | 33 | 25 |
| three/three_v3 | 182 | 25 | 25 |
| three/three_v4 | 50 | 10 | 10 |
| three/three_v5 | 182 | 25 | 25 |
| thumbs_down/thumbs_down_v1 | 500 | 108 | 100 |
| thumbs_down/thumbs_down_v2 | 200 | 50 | 42 |
| thumbs_up/thumbs_up_v1 | 461 | 100 | 100 |
| thumbs_up/thumbs_up_v2 | 239 | 50 | 50 |
| two/two_v1 | 224 | 50 | 50 |
| two/two_v2 | 224 | 50 | 50 |
| two/two_v3 | 20 | 4 | 4 |
| two/two_v4 | 225 | 50 | 49 |

Groups (blocks) per split: {'train': 238, 'val': 50, 'test': 51}. Overlap: {'train&val': 0, 'train&test': 0, 'val&test': 0}.
Versions missing from a split: none.