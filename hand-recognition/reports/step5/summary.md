# Test results

1167 test hands from 51 groups (people, or runs of consecutive frames) not used in training.
Live classifier (config.yaml): Hybrid CNN + Random Forest.

| Model | Accuracy | Precision | Recall | F1 | Action F1 | Command accuracy | False trigger at 0.8 | Wrong action at 0.8 |
|---|---|---|---|---|---|---|---|---|
| Hybrid CNN + Decision Tree | 98.6% | 98.6% | 98.6% | 98.5% | 98.5% | 98.6% | n/a | 1.4% |
| Hybrid CNN + Random Forest | 99.3% | 99.3% | 99.2% | 99.3% | 99.3% | 99.3% | n/a | 0.1% |
| CNN softmax layer | 99.0% | 99.0% | 98.9% | 98.9% | 98.9% | 99.0% | n/a | 0.2% |

Accuracy is per model class. Command accuracy merges classes that send the same kiosk label (kiosk_labels in config.yaml); with one class per command it equals accuracy.

Thumb rule for palm (thumb open) and four (thumb folded): palm and four test hands 99.7% by the model alone, 100.0% with the rule; all test hands 99.1%.

With the live 'none of these' checks: 1.5% of test hands answered no_gesture (0.9% unlike any training hand, 0.1% sideways thumb, 0.4% fingers not matching the answer); accuracy of the rest 99.7%; wrong action 0.3%.

Mirrored test (other hand): accuracy 99.1% before the checks; with them 1.5% answered no_gesture, accuracy of the rest 99.7%, wrong action 0.3%.

| Variant folder | Test hands | Hybrid CNN + Random Forest accuracy |
|---|---|---|
| thumbs_down/thumbs_down_v2 | 42 | 90.5% |
| three/three_v5 | 25 | 92.0% |
| three/three_v1 | 33 | 97.0% |
| palm/palm_v1 | 76 | 98.7% |
| four/four_v1 | 75 | 100.0% |
| fist/fist_v1 | 50 | 100.0% |
| fist/fist_v3 | 50 | 100.0% |
| fist/fist_v2 | 50 | 100.0% |
| one/one_v2 | 75 | 100.0% |
| one/one_v1 | 75 | 100.0% |
| four/four_v2 | 78 | 100.0% |
| palm/palm_v2 | 75 | 100.0% |
| three/three_v3 | 25 | 100.0% |
| three/three_v2 | 25 | 100.0% |
| three/three_v4 | 10 | 100.0% |
| thumbs_down/thumbs_down_v1 | 100 | 100.0% |
| thumbs_up/thumbs_up_v1 | 100 | 100.0% |
| thumbs_up/thumbs_up_v2 | 50 | 100.0% |
| two/two_v1 | 50 | 100.0% |
| two/two_v2 | 50 | 100.0% |
| two/two_v3 | 4 | 100.0% |
| two/two_v4 | 49 | 100.0% |

Median time per hand: mediapipe_ms (dataset run) 65.84 ms, cnn_features_ms 52.13 ms, random_forest_ms 1.86 ms.
Hybrid CNN + Random Forest: 25 trees, mean depth 7.3.

False trigger at 0.8 needs test photos of a no_gesture class (reject_classes in config.yaml), which the dataset does not have, so it shows n/a. The false trigger test below measures it instead.

False trigger test (live camera test, false_trigger_test.py): 1 false actions in 120.4 s (0.50 per minute); 1.1% of hand frames accepted as a command.

| Lighting | Hands | Brightened | MediaPipe found | Found and correct | Found without low-light step | Correct without low-light step |
|---|---|---|---|---|---|---|
| normal | 320 | 6.2% | 100.0% | 97.5% | 100.0% | 97.8% |
| dim | 320 | 87.8% | 87.5% | 74.7% | 35.6% | 33.1% |
| bright | 320 | 0.0% | 96.2% | 93.8% | 96.2% | 93.8% |

Brightened: photos darker than mediapipe.low_light.max_brightness, which the live server denoises and brightens before MediaPipe (the same step is applied here).

Reference: Shaik et al. (2023) reported 93% for their hybrid and 89% for a CNN alone on a different dataset.