**Maxwell's equations**, in differential form:

\[
\begin{aligned}
\nabla \cdot \mathbf{E} &= \frac{\rho}{\varepsilon_0}, &\qquad \nabla \times \mathbf{E} &= -\frac{\partial \mathbf{B}}{\partial t}, \\
\nabla \cdot \mathbf{B} &= 0, &\qquad \nabla \times \mathbf{B} &= \mu_0 \mathbf{J} + \mu_0 \varepsilon_0 \frac{\partial \mathbf{E}}{\partial t}.
\end{aligned}
\]

**The Gaussian integral.** Squaring \( I = \int_{-\infty}^{\infty} e^{-x^2}\,dx \) and switching to polar coordinates:

\[
I^2 = \int_0^{2\pi} \int_0^{\infty} e^{-r^2}\, r \, dr \, d\theta = \pi \quad\Longrightarrow\quad \boxed{\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}}
\]

**The Fourier transform** turns convolution into multiplication: if \( \hat f(\xi) = \int_{\mathbb{R}} f(x)\, e^{-2\pi i x \xi}\, dx \), then \( \widehat{f * g} = \hat f \cdot \hat g \), and for a Gaussian

\[
f(x) = e^{-\pi x^2} \quad\Longrightarrow\quad \hat f(\xi) = e^{-\pi \xi^2}.
\]

**Diagonalising** a symmetric matrix, \( A = Q \Lambda Q^\top \) with \( Q^\top Q = I \):

\[
\begin{pmatrix} 2 & 1 \\ 1 & 2 \end{pmatrix}
= \frac{1}{\sqrt 2}\begin{pmatrix} 1 & -1 \\ 1 & 1 \end{pmatrix}
\begin{pmatrix} 3 & 0 \\ 0 & 1 \end{pmatrix}
\frac{1}{\sqrt 2}\begin{pmatrix} 1 & 1 \\ -1 & 1 \end{pmatrix}
\]

**Bayes' theorem**, with a case split in text:

\[
P(H \mid D) = \frac{P(D \mid H)\, P(H)}{P(D)}, \qquad
P(D) = \begin{cases} \sum_i P(D \mid H_i)\, P(H_i) & \text{for discrete } H_i, \\ \int P(D \mid h)\, p(h)\, dh & \text{otherwise.} \end{cases}
\]

Euler's identity \( e^{i\pi} + 1 = 0 \) sits in a line of text, as does the Basel sum \( \sum_{n=1}^{\infty} \frac{1}{n^2} = \frac{\pi^2}{6} \).

**A commutative square**, drawn by typst:

```typst
#import "@preview/fletcher:0.5.8": diagram, node, edge
#diagram(spacing: 4em, $
  V edge(T, ->) edge("d", iota_V, ->, label-side: #right) & W edge("d", iota_W, ->, label-side: #left) \
  V^* & W^* edge("l", T^*, ->, label-side: #left)
$)
```
