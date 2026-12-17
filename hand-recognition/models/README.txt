This folder fills itself:
  hand_landmarker.task         MediaPipe hand model, downloaded on the first run
  cnn.keras, labels.json       made by step3_train_cnn.py
  feature_extractor.keras      made by step3_train_cnn.py (the CNN's 128-number hand summary)
  decision_tree.joblib         made by step4_train_decision_tree.py (the single tree, for comparison)
  random_forest.joblib         made by step4_train_decision_tree.py (used live: classifier in config.yaml)
  rejection.npz                made by step4_train_decision_tree.py (the "unlike training" check)
