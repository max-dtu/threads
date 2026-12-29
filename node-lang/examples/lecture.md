# Regularization & Gradient Descent

A short interactive mini-lecture written in **The Node Language v1.3 (Teacher Edition)** — showcasing objectives, steps, flashcards, auto-checks, worked solutions, rubrics, runnable code, and an offline widget in one plain `.md` file.[^1]

> [!OBJECTIVES] Learning Objectives
> - Explain how ==L2 (Ridge) regularization== controls the bias–variance tradeoff
> - Run gradient descent and verify convergence numerically
> - Distinguish L2 shrinkage from L1 sparsity

## 1. The Objective

$$\boxed{J(\mathbf{w}) = \underset{\mathbf{w} \in \mathbb{R}^d}{\min} \; \underbrace{\frac{1}{n}\sum_{i=1}^{n}(y_i - \mathbf{w}^T \mathbf{x}_i)^2}_{\text{MSE loss}} + \lambda \|\mathbf{w}\|_2^2}$$

The penalty parameter $\lambda$ controls the {{bias–variance tradeoff}}: larger $\lambda$ shrinks weights closer to zero.

:::steps Worked Derivation
1. Start with the regularized objective $J(\mathbf{w}) = \frac{1}{n}\|X\mathbf{w} - \mathbf{y}\|_2^2 + \lambda\|\mathbf{w}\|_2^2$.
2. Differentiate with respect to $\mathbf{w}$: $\nabla_{\mathbf{w}} J(\mathbf{w}) = \frac{2}{n} X^T(X\mathbf{w} - \mathbf{y}) + 2\lambda \mathbf{w}$.
3. Set $\nabla_{\mathbf{w}} J(\mathbf{w}) = 0$ and solve: $\mathbf{w}^* = (X^T X + n\lambda I)^{-1} X^T \mathbf{y}$.
:::

:::solution Check When $\lambda > 0$
Because $n\lambda I$ adds positive eigenvalues, $X^T X + n\lambda I$ is always invertible!
:::

## 2. Run Gradient Descent Live

```js
// 1D minimization of f(w) = (w - 3)^2 + 0.5 * w^2
let w = 0;
const lr = 0.2;
for (let step = 1; step <= 6; step++) {
  const grad = 2 * (w - 3) + w;
  w -= lr * grad;
  console.log(`step ${step}: w = ${w.toFixed(4)}`);
}
`final w = ${w.toFixed(4)} (exact = 2.0000)`
```

## 3. Interactive Learning-Rate Explorer

```app
<!-- title: Learning Rate Slider -->
<!-- height: 210 -->
<style>
  body { font-family: system-ui, sans-serif; padding: 14px; margin: 0; color: #0f172a; background: #f8fafc; }
  label { display: flex; justify-content: space-between; font-weight: 600; font-size: 14px; }
  input { width: 100%; margin: 10px 0; }
  .bar { height: 14px; border-radius: 7px; background: #10b981; transition: width 0.15s; }
  .track { width: 100%; background: #e2e8f0; border-radius: 7px; overflow: hidden; margin-top: 6px; }
  small { color: #475569; display: block; margin-top: 8px; }
</style>
<label><span>Learning rate η</span><span id="val">0.20</span></label>
<input id="lr" type="range" min="0.02" max="1.05" step="0.01" value="0.20">
<div class="track"><div id="bar" class="bar" style="width:20%"></div></div>
<small id="msg">Smooth convergence toward the minimum.</small>
<script>
  const lr = document.getElementById('lr');
  const val = document.getElementById('val');
  const bar = document.getElementById('bar');
  const msg = document.getElementById('msg');
  function update() {
    const v = Number(lr.value);
    val.textContent = v.toFixed(2);
    const pct = Math.min(100, Math.round(Math.abs(1 - 2 * v) * 100));
    bar.style.width = pct + '%';
    bar.style.background = v > 0.95 ? '#ef4444' : v > 0.5 ? '#f59e0b' : '#10b981';
    msg.textContent = v > 0.95 ? 'Too large — updates overshoot and diverge!' : v > 0.5 ? 'Oscillating around the minimum.' : 'Smooth convergence toward the minimum.';
  }
  lr.addEventListener('input', update);
  update();
</script>
```

## 4. Flashcards & Auto-Checks

:::cards Key Terms
Overfitting :: Low training error, high test error.
L2 (Ridge) :: Adds $\lambda \|\mathbf{w}\|_2^2$ penalty to shrink weights smoothly.
Learning rate $\eta$ :: Step size used in each gradient descent update.
:::

Check: For $f(w) = (w - 3)^2 + 0.5w^2$, what is the exact minimizer $w^*$?
Answer: 2
Hint: Solve $2(w - 3) + w = 0$.
Explain: $3w = 6 \implies w^* = 2$.

Quiz: Which statements are true about L2 regularization?
- [x] Adds a penalty proportional to squared weights
- [ ] Sets most weights to exact zero
- [x] Reduces variance when features are correlated
Explain: L2 shrinks weights smoothly toward zero without forcing exact sparsity (exact zeros come from L1 / Lasso).

## 5. Lab Rubric

:::rubric Assignment Rubric
- [x] Standardized input features (3 pts)
- [ ] Implemented Ridge closed-form solution (4 pts)
- [ ] Compared $\lambda$ values on validation set (3 pts)
:::

[^1]: Every construct above renders offline in `node-lang/renderer.js` with zero external libraries.
