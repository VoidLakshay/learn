---
id: ml-theory
title: ML & Statistics Theory
group: AI
icon: 📈
summary: Bias-variance, regularization, optimisation, metrics, statistics, neural nets, CNNs, RNNs, Transformers, BERT vs GPT, tokenizers, transfer learning and data leakage.
---

## What is the bias-variance trade-off, and how do you spot overfitting and underfitting? {mid}

### Short answer
Bias is error from a model that is too simple to capture the real pattern (underfitting). Variance is error from a model that is too sensitive to the training data (overfitting). As complexity grows, bias goes down and variance goes up, and you look for the point where total error on unseen data is lowest.

### Deep dive
For squared error, expected test error = bias squared + variance + irreducible noise. Noise cannot be removed.

- **High bias (underfit):** both training and validation error are high and close together. Example: a straight line on curved data.
- **High variance (overfit):** training error is very low but validation error is much higher. Example: a deep decision tree that memorises every row.

**Diagnosing with learning curves.** Plot train and validation error against training set size or training epochs.
- Both high and flat: underfitting. Fix by more features, a richer model, less regularization, longer training.
- Big gap: overfitting. Fix by more data, simpler model, regularization, dropout, early stopping, data augmentation, ensembling.

**Ensembles show the trade-off nicely.** Bagging (random forest) averages many high-variance trees and reduces variance. Boosting (gradient boosting) adds weak, high-bias learners step by step and reduces bias.

```python
from sklearn.model_selection import validation_curve
from sklearn.tree import DecisionTreeClassifier
import numpy as np

train, val = validation_curve(
    DecisionTreeClassifier(), X, y,
    param_name="max_depth", param_range=range(1, 15), cv=5)
print(train.mean(axis=1), val.mean(axis=1))  # gap widens as depth grows
```

### Senior-level insight
- Modern huge neural networks can overfit the training set perfectly and still generalise well, so "more complex always means worse" is not a law. But the practical advice still holds: always measure on held-out data.
- Before tuning the model, check data quality and leakage; they cause more trouble than model choice.
- A big gap may also mean the train and validation sets come from different distributions.

### Follow-ups interviewers ask
- How does regularization fit in? It adds bias to reduce variance (next question).
- How does more data help? Mostly reduces variance, not bias.
- What is irreducible error? Noise in the labels or features that no model can explain.

## How do L1 and L2 regularization and dropout reduce overfitting? When would you use each? {mid}

### Short answer
Regularization penalises model complexity so it cannot fit noise. L2 shrinks all weights toward zero, L1 pushes many weights exactly to zero (feature selection), and dropout randomly turns off neurons during training so the network cannot depend on any single one.

### Deep dive
Loss with a penalty: `L = data_loss + lambda * penalty(w)`.

- **L2 (Ridge, weight decay):** penalty = sum of w squared. Gradient pulls each weight proportionally to its size, so weights get small but rarely zero. Handles correlated features well by spreading weight between them. Default choice.
- **L1 (Lasso):** penalty = sum of absolute w. The constant-size pull drives unimportant weights to exactly zero, giving sparse models. Useful when you suspect few features matter or want interpretability. With correlated features it tends to pick one arbitrarily.
- **Elastic Net:** mix of both.
- **Dropout:** in each training step, zero each activation with probability p (for example 0.1 to 0.5). Acts like training an ensemble of sub-networks. At inference all neurons are on (frameworks scale values so the expected output matches).
- **Others:** early stopping, data augmentation, smaller model, batch norm side effects.

Features should be scaled before L1/L2, otherwise the penalty treats features unfairly. `lambda` (alpha in sklearn) is tuned with cross-validation.

```python
from sklearn.linear_model import Ridge, Lasso
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

ridge = make_pipeline(StandardScaler(), Ridge(alpha=1.0))
lasso = make_pipeline(StandardScaler(), Lasso(alpha=0.1))
```

### Senior-level insight
- Regularization has a Bayesian view: L2 equals a Gaussian prior on weights, L1 a Laplace prior.
- Too much regularization causes underfitting; always tune it.
- In transformers, AdamW applies weight decay separately from the gradient update, which is the correct form for adaptive optimisers.
- Dropout is less common in some modern large models, but still used in many architectures.

### Follow-ups interviewers ask
- Why does L1 give sparsity? Its penalty has a corner at zero (see deep dive).
- Dropout at inference? Off.
- How do you choose lambda? Cross-validation.

## How do you choose a loss function? Compare MSE, MAE, cross-entropy and others. {mid}

### Short answer
The loss is what the optimiser minimises, so it should match your goal. Use MSE or MAE (or Huber) for regression, binary cross-entropy for two classes, and categorical cross-entropy for many classes. Hinge loss and others exist for special cases.

### Deep dive
**Regression**
- **MSE:** average of squared errors. Smooth, easy to optimise, but punishes big errors heavily, so outliers dominate. It estimates the conditional mean.
- **MAE:** average of absolute errors. Robust to outliers, estimates the median, but its gradient has constant size and is not defined at zero.
- **Huber:** quadratic for small errors, linear for large ones. A good compromise.

**Classification**
- **Cross-entropy (log loss):** `-sum(y * log(p))`. It punishes confident wrong predictions very strongly and is the negative log-likelihood of the labels, so it trains calibrated probabilities. Binary version uses sigmoid; multi-class uses softmax.
- **Hinge loss:** used by SVMs, focuses on the margin.
- **Why not MSE for classification?** With sigmoid output, MSE gradients become tiny when the model is confidently wrong, so learning is slow. Cross-entropy gives a strong gradient there.

**Other**
- **Weighted/focal loss:** for imbalanced data.
- **Contrastive/triplet loss:** for embeddings.
- **Language models:** cross-entropy over the next token.

```python
import numpy as np
def bce(y, p, eps=1e-12):
    p = np.clip(p, eps, 1 - eps)
    return -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))
```

### Senior-level insight
- Loss and business metric often differ. You train with cross-entropy but report precision at a threshold or revenue impact; make sure improving one improves the other.
- Clip probabilities to avoid log(0).
- Outlier handling is a modelling choice: MSE says "big errors matter a lot", MAE says "all errors matter equally".

### Follow-ups interviewers ask
- Why is cross-entropy tied to softmax? Together they give a simple gradient: prediction minus label.
- When is MAE better? Heavy-tailed noise or outliers.
- What is label smoothing? Soften one-hot targets to reduce overconfidence.

## Explain gradient descent and its variants (SGD, momentum, Adam). Why does Adam work well, and what are its drawbacks? {mid}

### Short answer
Gradient descent updates weights in the direction that reduces the loss: `w = w - lr * gradient`. SGD uses a small random batch to estimate the gradient, which is faster and noisy. Momentum smooths updates, and Adam adapts a learning rate per parameter using running averages of gradients and their squares.

### Deep dive
**Batch vs mini-batch vs SGD.** Full-batch uses all data per step (accurate, slow). Pure SGD uses one sample (very noisy). Mini-batch (32 to 1024) is the practical choice: it uses GPUs well and the noise can help escape poor spots.

**Momentum.** Keeps a velocity: `v = beta*v + grad; w -= lr*v`. Speeds up along consistent directions and dampens oscillation in narrow valleys.

**RMSProp/Adagrad idea.** Divide the step by the root of a running average of squared gradients, so parameters with large gradients take smaller steps.

**Adam.** Combines momentum (first moment m) and RMSProp (second moment v), with bias correction:

```python
m = b1*m + (1-b1)*g
v = b2*v + (1-b2)*g*g
m_hat = m / (1 - b1**t)
v_hat = v / (1 - b2**t)
w -= lr * m_hat / (v_hat**0.5 + 1e-8)
```
Typical values: b1 = 0.9, b2 = 0.999, lr around 1e-3 (smaller for transformers, e.g. 1e-4 to 1e-5 for fine-tuning).

**Learning rate** is the most important hyperparameter. Too high: loss diverges or bounces. Too low: slow or stuck. Use warmup then decay (cosine or linear schedules), common in transformers.

### Senior-level insight
- Adam converges fast with little tuning, so it is the default for deep nets. Plain SGD with momentum can generalise slightly better on some vision tasks but needs more tuning.
- Use **AdamW** (decoupled weight decay) rather than Adam with L2.
- Use gradient clipping to handle exploding gradients, especially in RNNs and transformers.
- Features and inputs should be normalised; poorly scaled inputs make the loss surface hard to optimise.
- Loss spikes are often a learning rate or data problem, not a model problem.

### Follow-ups interviewers ask
- What is a learning rate schedule? Change the rate over training (warmup, decay).
- Local minima a problem? In high dimensions, saddle points and flat regions matter more.
- Why mini-batches? Hardware efficiency and useful noise.

## Explain backpropagation intuitively. Why do gradients vanish or explode? {senior}

### Short answer
Backpropagation computes how much each weight contributed to the loss by applying the chain rule backwards through the network, reusing intermediate results. The forward pass computes outputs and loss; the backward pass sends gradients from the loss to each layer. Gradients vanish or explode because they are products of many numbers, which shrink to zero or grow huge as depth increases.

### Deep dive
A network is a chain of functions: `x -> layer1 -> layer2 -> ... -> loss`. To get d(loss)/d(w1) you multiply local derivatives along the path. Backprop does this efficiently: for each layer it takes the gradient coming from above, multiplies by its local derivative, passes the result down, and also produces its own weight gradient. It is reverse-mode automatic differentiation, and cost is roughly the same as one or two forward passes.

```python
# tiny example: y = w2 * relu(w1 * x), loss = (y - t)^2
x, t, w1, w2 = 2.0, 1.0, 0.5, 0.8
h_pre = w1 * x; h = max(0, h_pre); y = w2 * h
dL_dy = 2 * (y - t)
dL_dw2 = dL_dy * h
dL_dh = dL_dy * w2
dL_dw1 = dL_dh * (1.0 if h_pre > 0 else 0.0) * x
```

**Vanishing gradients.** Sigmoid and tanh have derivatives below 1 (sigmoid at most 0.25). Multiply many of them and the gradient near the input layers becomes tiny, so early layers barely learn.

**Exploding gradients.** If weights are large, repeated multiplication blows up, giving NaN losses.

**Fixes**
- ReLU-family activations (derivative 1 for positive inputs).
- Careful initialisation (He for ReLU, Xavier for tanh).
- Batch/layer normalisation.
- Residual connections, which give gradients a direct path.
- Gradient clipping, and gated units (LSTM/GRU) for sequences.

### Senior-level insight
- Dead ReLUs (always output zero) are a real failure; leaky ReLU or lower learning rates help.
- If loss is NaN, check learning rate, data (NaN/inf inputs), log(0), and divide by zero before blaming architecture.
- Memory: backprop stores activations from the forward pass. Gradient checkpointing trades compute for memory.
- A good debug trick: overfit a tiny batch first. If the model cannot, there is a bug.

### Follow-ups interviewers ask
- Why do residual connections help? They add an identity path for gradients.
- What is autograd? Automatic reverse-mode differentiation as in PyTorch.
- What is gradient clipping? Cap the gradient norm.

## Explain linear and logistic regression, their assumptions and how they are trained. {mid}

### Short answer
Linear regression predicts a number as a weighted sum of features, fitted by minimising squared error. Logistic regression passes that weighted sum through a sigmoid to output a probability for a binary class, fitted by minimising cross-entropy. Both are simple, fast, interpretable baselines that you should try before complex models.

### Deep dive
**Linear regression.** `y_hat = w.x + b`. Solve with the normal equation (closed form, fine for small feature counts) or gradient descent (scales to big data). Assumptions for inference: linear relationship, independent errors, constant error variance (homoscedasticity), roughly normal residuals, and no strong multicollinearity. For pure prediction, these matter less, but violations hurt interpretability and confidence intervals.

**Logistic regression.** `p = sigmoid(w.x + b)`, where `sigmoid(z) = 1 / (1 + e^-z)`. It models the log-odds as linear: `log(p / (1 - p)) = w.x + b`. So `e^w` is the multiplicative change in odds for a one-unit change in that feature. The decision boundary is linear. No closed form; trained with gradient methods on cross-entropy. The classification threshold (0.5 by default) is a separate choice.

```python
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

clf = make_pipeline(StandardScaler(), LogisticRegression(C=1.0, max_iter=1000))
clf.fit(X_train, y_train)
probs = clf.predict_proba(X_test)[:, 1]
```

For many classes, use softmax (multinomial logistic regression).

### Senior-level insight
- Outliers hurt linear regression because of squared error; check residuals and consider Huber loss.
- Perfectly separable data makes logistic weights grow without bound; regularization fixes it (sklearn applies L2 by default).
- Multicollinearity makes coefficients unstable; use regularization or drop features.
- Logistic regression outputs reasonably calibrated probabilities, which is a big reason it is still used in credit, ads and medicine.
- A strong baseline: if a gradient boosting model barely beats logistic regression, prefer the simple one.

### Follow-ups interviewers ask
- Why not use linear regression for classification? Unbounded output and poor loss fit.
- How do you handle non-linearity? Feature engineering, interactions, or non-linear models.
- Interpret a coefficient? Change in log-odds per unit (after scaling, per standard deviation).

## Which evaluation metrics do you use for classification? Explain the confusion matrix, precision, recall, F1, ROC-AUC and how you handle class imbalance. {senior}

### Short answer
Accuracy misleads when classes are imbalanced. Use the confusion matrix to see error types, precision (how many flagged are right), recall (how many real cases were found), F1 (their balance), and ROC-AUC or PR-AUC for threshold-free ranking quality. Choose by the cost of false positives versus false negatives.

### Deep dive
**Confusion matrix:** TP, FP, FN, TN.
- **Precision** = TP / (TP + FP). "When I raise an alert, how often is it real?"
- **Recall** (sensitivity) = TP / (TP + FN). "Of all real cases, how many did I catch?"
- **F1** = harmonic mean of precision and recall. Punishes a big gap.
- **Specificity** = TN / (TN + FP).

**Example:** fraud at 0.1 percent. A model that says "never fraud" has 99.9 percent accuracy and zero recall. Accuracy is useless here.

**ROC-AUC.** The ROC curve plots recall (TPR) against false positive rate at every threshold. AUC is the probability that a random positive is ranked above a random negative. 0.5 is random, 1.0 is perfect. **PR-AUC** (precision-recall) is more informative under heavy imbalance, because ROC's false positive rate can look good when negatives are huge.

**Choosing a threshold.** The model outputs a score; you pick the threshold by business cost. Cancer screening: high recall. Spam deletion: high precision.

**Imbalance techniques**
- Class weights or weighted loss.
- Resample (oversample minority, undersample majority, SMOTE) **only on the training set**.
- Threshold tuning.
- Collect more minority data.

```python
from sklearn.metrics import classification_report, roc_auc_score, average_precision_score
print(classification_report(y_test, pred))
print(roc_auc_score(y_test, scores), average_precision_score(y_test, scores))
```

### Senior-level insight
- Resampling before the train/test split leaks information. Split first.
- Report metrics at the operating threshold, not only AUC.
- Check calibration if you use probabilities for decisions.
- For regression use MAE, RMSE and R squared; for ranking, nDCG and MRR.

### Follow-ups interviewers ask
- Precision vs recall trade-off? Raising the threshold increases precision and lowers recall.
- ROC-AUC vs PR-AUC? PR-AUC for rare positives.
- Macro vs micro F1? Macro averages per-class scores equally; micro pools all examples.

## How do cross-validation and model selection work, and what mistakes do people make? {senior}

### Short answer
Cross-validation splits data into k folds, trains on k-1 folds, validates on the held-out fold, and averages the scores. It gives a more stable estimate than a single split and is used to tune hyperparameters and compare models. Keep a final untouched test set for the last, honest evaluation.

### Deep dive
**Splits**
- **Train:** fit the parameters.
- **Validation (or CV folds):** tune hyperparameters, pick the model.
- **Test:** used once at the end to estimate real performance.

**Variants**
- **k-fold (k = 5 or 10):** standard.
- **Stratified k-fold:** keeps class proportions in each fold; use for classification, especially imbalanced.
- **Group k-fold:** keeps all rows of one group (user, patient) in the same fold.
- **Time-series split:** train on the past, validate on the future, never shuffle.
- **Nested CV:** an inner loop tunes hyperparameters, an outer loop estimates performance, to avoid optimistic bias.

**Search.** Grid search is exhaustive; random search often finds good settings faster; Bayesian optimisation (Optuna) is smarter for expensive models.

```python
from sklearn.model_selection import GridSearchCV, StratifiedKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression

pipe = Pipeline([("sc", StandardScaler()), ("clf", LogisticRegression(max_iter=1000))])
cv = StratifiedKFold(5, shuffle=True, random_state=0)
search = GridSearchCV(pipe, {"clf__C": [0.01, 0.1, 1, 10]}, cv=cv, scoring="f1")
search.fit(X_train, y_train)
```
Putting the scaler inside the pipeline means it is fitted only on each training fold.

### Senior-level insight
- The common mistake: preprocess (scale, impute, select features) on the full dataset before splitting. That is data leakage.
- If you tune on the test set repeatedly, it stops being a test set.
- Time-ordered data with random folds gives unrealistically good scores.
- Report the mean and the spread across folds; a big spread signals instability.
- Pick the simplest model within noise of the best.

### Follow-ups interviewers ask
- Why stratify? Stable class ratios in each fold.
- Can you use CV for deep nets? Often too costly; use a fixed validation set.
- What is a holdout set? A final test set never used for tuning.

## Explain k-means and PCA. When do you use unsupervised learning and what are the pitfalls? {senior}

### Short answer
Unsupervised learning finds structure without labels. K-means groups points into k clusters by repeatedly assigning points to the nearest centroid and recomputing centroids. PCA finds new orthogonal axes (principal components) that capture the most variance, so you can reduce dimensions while keeping most information.

### Deep dive
**K-means**
1. Pick k initial centroids (k-means++ gives better starts).
2. Assign each point to the nearest centroid.
3. Move each centroid to the mean of its points.
4. Repeat until assignments stop changing.
It minimises within-cluster squared distance. It assumes roughly round, similar-sized clusters, is sensitive to scale and outliers, and can land in local optima, so run it several times. Choose k with the elbow method, silhouette score, or domain knowledge.

**PCA.** Centre (and usually scale) the data, compute the covariance matrix, find its eigenvectors (directions) and eigenvalues (variance along each). Keep the top components that explain, say, 95 percent of variance. In practice use SVD.

```python
from sklearn.decomposition import PCA
from sklearn.preprocessing import StandardScaler
from sklearn.cluster import KMeans

Xs = StandardScaler().fit_transform(X)
pca = PCA(n_components=0.95).fit(Xs)
Z = pca.transform(Xs)
labels = KMeans(n_clusters=4, n_init=10, random_state=0).fit_predict(Z)
print(pca.explained_variance_ratio_.sum())
```

**Uses.** Customer segmentation, anomaly detection, visualisation (2D), compression, denoising, speeding up other models.

### Senior-level insight
- Always scale features first; otherwise a large-unit feature dominates distance and variance.
- PCA is linear and variance does not always mean importance. Components are hard to interpret. For non-linear structure, t-SNE or UMAP are used for visualisation only, not as general features.
- K-means on high-dimensional data suffers from the curse of dimensionality; reduce dimensions first.
- Clusters are not "truth". Validate them by usefulness: stability, business meaning.
- Alternatives: DBSCAN for arbitrary shapes and noise, Gaussian mixtures for soft clusters.

### Follow-ups interviewers ask
- How do you pick k? Elbow, silhouette, stability.
- Does PCA need scaling? Usually yes.
- K-means vs DBSCAN? DBSCAN finds non-round clusters and outliers, no k needed.

## Which probability and statistics concepts should every ML engineer know? Cover Bayes theorem, distributions, z-scores and outliers, correlation vs causation, p-values and confidence intervals. {senior}

### Short answer
Bayes theorem updates beliefs with evidence. Distributions describe how values spread (normal, binomial, Poisson). Z-scores measure distance from the mean in standard deviations. Correlation does not mean causation. A p-value is how surprising the data would be if there were no effect; a confidence interval is a range of plausible values for a parameter.

### Deep dive
**Bayes.** `P(A|B) = P(B|A) * P(A) / P(B)`. Example: a disease affects 1 percent; a test catches 99 percent of cases and has a 5 percent false positive rate. Chance you are sick after a positive test: `0.99*0.01 / (0.99*0.01 + 0.05*0.99)`, about 16.7 percent. The low base rate dominates. This is why precision drops on rare events.

**Distributions**
- **Normal:** bell curve, from sums of many small effects. About 68, 95 and 99.7 percent of values lie within 1, 2 and 3 standard deviations.
- **Binomial:** number of successes in n yes/no trials.
- **Poisson:** count of events in a fixed interval (requests per second).
- **Heavy-tailed (power law, log-normal):** latency, income; the mean misleads, so use the median and percentiles.

**Z-score and outliers.** `z = (x - mean) / std`. Values beyond about 3 are often flagged. It assumes roughly normal data and the mean and std are themselves hurt by outliers; the IQR rule (1.5 times IQR beyond quartiles) or median absolute deviation is more robust.

**Correlation vs causation.** Correlation measures linear association (-1 to 1). Ice cream sales and drownings correlate because both rise with temperature (a confounder). Causation needs randomised experiments (A/B tests) or careful causal methods.

**P-values and confidence intervals.** The p-value is the probability of seeing data at least this extreme if the null hypothesis is true. It is not the probability the hypothesis is true. A 95 percent confidence interval means: if you repeated the study many times, about 95 percent of such intervals would contain the true value.

### Senior-level insight
- Statistical significance is not practical significance; with huge samples, tiny effects get tiny p-values.
- Testing many hypotheses inflates false positives; correct for multiple comparisons (Bonferroni) or pre-register.
- Do not peek at A/B tests and stop early when p dips below 0.05.
- Report effect sizes with intervals, not only p-values.
- Check for Simpson's paradox: a trend reverses when data is grouped.

### Follow-ups interviewers ask
- What is the central limit theorem? Means of many samples are roughly normal, whatever the source.
- Type I vs type II error? False positive vs false negative.
- How do you run an A/B test? Random assignment, sample size from power analysis, fixed duration.

## Explain how a neural network works and how a CNN processes images. {mid}

### Short answer
A neural network is layers of units; each computes a weighted sum of inputs plus a bias and applies a non-linear activation. Stacking layers lets it learn complex functions, trained with backpropagation. A CNN uses small shared filters that slide over an image to detect local patterns (edges, then shapes, then objects), which needs far fewer parameters than a fully connected layer.

### Deep dive
**Basics.** A layer computes `h = activation(W x + b)`. Without a non-linear activation (ReLU, GELU, sigmoid), stacked layers collapse into one linear map. Output layer: softmax for classes, none for regression. Training loops: forward pass, loss, backward pass, optimiser step.

**CNN building blocks**
- **Convolution:** a small kernel (for example 3x3) slides across the image and computes dot products, creating a feature map. The same weights are reused at every position (weight sharing) so the network detects a pattern wherever it appears (translation equivariance).
- **Stride and padding:** control output size.
- **Pooling:** downsample (max pooling) for some invariance and less computation.
- **Depth of features:** early layers learn edges, middle layers textures and parts, late layers objects.
- **Classifier head:** flatten or global average pool, then dense layers.

```python
import torch.nn as nn
model = nn.Sequential(
    nn.Conv2d(3, 32, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
    nn.Conv2d(32, 64, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
    nn.AdaptiveAvgPool2d(1), nn.Flatten(), nn.Linear(64, 10),
)
```

**Why not dense layers on images?** A 224x224x3 image has about 150k inputs; a dense layer with 1000 units needs about 150M weights and ignores spatial structure.

**Notable designs.** ResNet added skip connections to train very deep nets. Vision Transformers (ViT) now compete with or replace CNNs at large scale.

### Senior-level insight
- With small datasets, use pretrained CNNs and fine-tune rather than training from scratch.
- Data augmentation (flip, crop, colour jitter) is a strong regularizer for vision.
- Batch normalisation stabilises and speeds training.
- CNN ideas (locality, weight sharing) are also used in audio and some text models.

### Follow-ups interviewers ask
- What is a receptive field? The input region influencing one output unit; grows with depth.
- Why ReLU? Cheap, avoids saturation for positive values.
- CNN vs ViT? CNN has built-in locality bias, good for small data; ViT needs more data.

## What are RNNs, LSTMs and GRUs, and why were they replaced by Transformers? {senior}

### Short answer
RNNs process a sequence one step at a time, carrying a hidden state as memory. LSTM and GRU add gates to control what to keep or forget, which eases vanishing gradients. They were replaced by Transformers because they are slow to train (sequential, not parallel) and still struggle with very long-range dependencies.

### Deep dive
**RNN.** `h_t = f(W_h h_(t-1) + W_x x_t)`. The same weights are used at every step. Training uses backpropagation through time. Gradients pass through many multiplications, so they vanish (early words are forgotten) or explode.

**LSTM.** Adds a **cell state**, an almost linear path through time, and three gates: forget (what to erase), input (what to write) and output (what to expose). Gates are sigmoids that scale values between 0 and 1. The mostly additive cell update lets gradients flow over longer spans.

**GRU.** A simpler version with two gates (update, reset) and no separate cell state. Fewer parameters, often similar accuracy.

**Why Transformers won**
1. **Parallelism:** an RNN needs step t-1 before step t, so GPUs sit idle. Self-attention processes all positions at once, so training scales to huge data.
2. **Long-range dependencies:** in attention any token can directly look at any other in one step, instead of through hundreds of hidden-state updates.
3. **Fixed-size bottleneck:** a seq2seq RNN squeezes the whole input into one vector; attention keeps access to all positions.
4. **Scaling:** transformers keep improving with more data and parameters.

**Trade-offs.** Attention costs O(n squared) in sequence length. RNNs use constant memory per step at inference and process streams cheaply, which is why newer state-space and linear-attention models (Mamba-style) revisit recurrence.

### Senior-level insight
- RNN/LSTM/GRU still make sense for small devices, streaming and tiny datasets; they are not obsolete.
- Know gradient clipping is standard for RNN training.
- Bidirectional RNNs see both directions but cannot be used for left-to-right generation.

### Follow-ups interviewers ask
- What is the exploding gradient fix? Clipping.
- LSTM vs GRU? GRU is lighter; LSTM has an explicit cell state.
- What replaced the seq2seq bottleneck first? Attention (Bahdanau), then the Transformer.

## Explain attention and the Transformer architecture. How do BERT and GPT differ? {senior}

### Short answer
Attention lets each token compute a weighted mix of all other tokens' information, where weights come from query-key similarity. A Transformer stacks self-attention and feed-forward layers with residual connections and layer norm, plus positional information. BERT is an encoder trained to fill in masked words (bidirectional, good for understanding); GPT is a decoder trained to predict the next token (left-to-right, good for generation).

### Deep dive
**Self-attention.** Each token vector is projected into a query Q, key K and value V. Attention is `softmax(Q K^T / sqrt(d)) V`. The dot product scores how relevant each token is to the current one; softmax makes weights; weights mix the values. The sqrt(d) scaling keeps scores in a good range. **Multi-head** attention runs several attentions in parallel so heads can learn different relations (syntax, coreference).

```python
import torch, math
def attention(Q, K, V, mask=None):
    scores = Q @ K.transpose(-2, -1) / math.sqrt(Q.size(-1))
    if mask is not None:
        scores = scores.masked_fill(mask == 0, float("-inf"))
    return torch.softmax(scores, dim=-1) @ V
```

**Block.** Attention, add and norm, feed-forward network, add and norm. Attention has no sense of order, so **positional encodings** (sinusoidal, learned, or rotary) are added.

**Encoder vs decoder**
- **Encoder (BERT):** every token sees all tokens (bidirectional). Pretrained with masked language modelling. Outputs contextual embeddings; fine-tuned for classification, NER, search embeddings.
- **Decoder (GPT):** uses a **causal mask** so a token sees only earlier tokens. Pretrained on next-token prediction, which also lets it generate text. Modern chat LLMs are decoder-only and then instruction-tuned and aligned.
- **Encoder-decoder (T5, original Transformer):** good for translation and summarisation.

**Cost.** Attention is O(n squared) in time and memory; tricks like FlashAttention, sparse or sliding windows and KV caching help.

### Senior-level insight
- Bidirectional encoders cannot generate naturally; decoders can do understanding tasks through prompting, which is why they dominate now. Encoders remain cheap and strong for embeddings, rerankers and classification.
- Layer norm placement (pre-norm) matters for stable training of deep models.
- Attention weights are not a reliable explanation of model decisions.

### Follow-ups interviewers ask
- Why divide by sqrt(d)? Prevent large dot products pushing softmax into tiny gradients.
- What is a causal mask? Blocks attention to future tokens.
- Why multiple heads? Different relation types in different subspaces.

## How do tokenizers work, and how do embeddings, transfer learning and fine-tuning relate? {senior}

### Short answer
A tokenizer converts text into integer IDs of sub-word pieces (BPE, WordPiece, SentencePiece) so the vocabulary stays manageable but rare words still work. An embedding layer maps each ID to a learned vector. Transfer learning reuses a model pretrained on huge data and adapts it to your task with a little data, which is far cheaper than training from scratch.

### Deep dive
**Tokenizers.** Word-level vocabularies explode and cannot handle unseen words; character-level sequences are too long. **BPE** starts from characters (or bytes) and repeatedly merges the most frequent adjacent pair until reaching a target vocabulary (for example 30k to 200k). Common words become one token; rare words split into pieces. WordPiece (BERT) and SentencePiece (language-independent, works on raw text) are close relatives.

Consequences: numbers, code, other languages and typos use more tokens; models can struggle with character-level tasks (counting letters in a word) because they see tokens, not letters. The tokenizer is part of the model: using a different one breaks it.

**Embeddings.** An embedding matrix of size vocab x d. Token ID selects a row. Learned during training so similar tokens get similar vectors. Contextual models (BERT, GPT) then update these through layers, so the same word gets a different vector in different sentences, unlike static Word2Vec/GloVe.

**Transfer learning.** Pretrain on a general task (language modelling, ImageNet classification), then:
- **Feature extraction:** freeze the base, train a new head.
- **Fine-tuning:** unfreeze some or all layers with a small learning rate.
- **Parameter-efficient tuning:** LoRA or adapters train few extra parameters.
- **Prompting/in-context learning:** no weight updates.
It works because early layers learn general features that transfer.

### Senior-level insight
- Use a small learning rate when fine-tuning to avoid catastrophic forgetting.
- Domain shift limits transfer: a model pretrained on web text may do poorly on medical notes.
- Budget by tokens, not words, and test the tokenizer on your real data.
- Reusing embeddings from one model with another model is not valid.

### Follow-ups interviewers ask
- Why sub-words? Open vocabulary with a fixed size.
- Static vs contextual embeddings? One vector per word vs one per word occurrence.
- When do you freeze layers? Small datasets or to keep general features.

## What is data leakage, and how do you detect and prevent it? {staff}

### Short answer
Data leakage is when information that would not be available at prediction time gets into training, so evaluation scores look great but the model fails in production. Typical causes are preprocessing before splitting, features that contain the answer, duplicates across splits, and random splits of time-ordered or grouped data. Prevention is mostly about careful splitting and pipelines.

### Deep dive
**Types**
- **Target leakage:** a feature is derived from or is only known after the label. Example: predicting loan default using "collections_status", or churn using "account_closed_date".
- **Train-test contamination:** scaling, imputing, encoding, feature selection or oversampling fitted on the full dataset before the split.
- **Duplicate or near-duplicate rows** in both train and test (same user, same image, augmented copies).
- **Group leakage:** the same patient, user or session in both train and test, so the model memorises the entity.
- **Temporal leakage:** random split of time series lets the model train on the future. Also using future-aggregated features.
- **LLM-era leakage:** benchmark or eval questions present in pretraining or fine-tuning data; golden-set items pasted into prompts.

**Detection signals**
- Results that are too good to be true (AUC near 1.0).
- One feature with extreme importance.
- A big drop when moving from offline evaluation to production.
- Model performance falls sharply with a proper time or group split.

**Prevention**
```python
from sklearn.pipeline import Pipeline
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold, cross_val_score

pipe = Pipeline([("imp", SimpleImputer()), ("sc", StandardScaler()),
                 ("clf", LogisticRegression(max_iter=1000))])
scores = cross_val_score(pipe, X, y, groups=user_ids, cv=GroupKFold(5))
```
- Split first, then fit all transformers on the training part only (use pipelines).
- Split by time or group when the data demands it.
- Deduplicate before splitting.
- For each feature ask: "Would I have this value at the moment of prediction?"
- Keep a final test set untouched; review feature lists with domain experts.

### Senior-level insight
- Leakage is the most common reason a model "worked in the notebook" and failed in production.
- Feature stores need point-in-time correct joins so training features match what was known then.
- Check train-serving skew: the same code path should compute features online and offline.
- Be suspicious first of great results, not of poor ones.

### Follow-ups interviewers ask
- How does leakage differ from overfitting? Leakage inflates evaluation itself; overfitting is real poor generalisation.
- How do you split time series? Walk-forward validation.
- What is train-serving skew? Features computed differently in training and production.
