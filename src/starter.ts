/** The text of a new paper, which works with every template. The dialog remembers the bibliography, so it is not here. */
export default `---
title: "Your title"
abstract: "Say in a few sentences what you did, how, and what you found."
keywords: [first keyword, second keyword]
authors:
  - name: First Author
    affiliation: Department
    institution: University
    address: City
    country: Country
    email: first@example.com
    corresponding: true
  - name: Second Author
    affiliation: Department
    institution: University
    address: City
    country: Country
    email: second@example.com
reference-section-title: References
---

# Introduction

Say what the problem is and why it matters. Cite a source with its key, for example \`[@smith2024]\`.

# Methods

Write inline math as $x_i$ and an equation on its own line:

$$ y = \\frac{1}{N} \\sum_{i=1}^{N} x_i $$

# Results

Add a figure with \`![Describe the figure here.](figure.png)\`. The table gives the numbers.

| Method   | Score |
| -------- | ----: |
| Baseline |  0.91 |
| Ours     |  0.93 |

: Describe the table here.

# Discussion

Say what the results mean and where they stop.

# Conclusion

Say what the reader should remember.
`;
