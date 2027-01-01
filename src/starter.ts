const AUTHORS = `authors:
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
`;

// The cover page shows the four texts below each other.
const DISSERTATION = `author: Your Name
text1: Doctor of Philosophy
text2: Your school
text3: Your university
text4: Year
acknowledgements: "Thank the people who helped you."
declaration: "I declare that I wrote this thesis myself."
`;

/** Return the text of a new paper. The dialog remembers the bibliography, so it is not here. */
export default (name: string): string => `---
title: "Your title"
abstract: "Say in a few sentences what you did, how, and what you found."
keywords: [first keyword, second keyword]
${name === 'dissertation' ? DISSERTATION : AUTHORS}reference-section-title: References
---

# Introduction

Say what the problem is and why it matters. Cite a source with its key, for example \`[@smith2024]\`.

# Methods

Write inline math as $x_i$ and an equation on its own line:

$$ y = \\frac{1}{N} \\sum_{i=1}^{N} x_i $$

# Results

Add a figure with \`![[figure.png|Describe the figure here.|300]] ^fig-one\`, where 300 is the width, and write \`[[#^fig-one]]\` for its number. [[#^tab-scores]] gives the scores.

| Method   | Score |
| -------- | ----: |
| Baseline |  0.91 |
| Ours     |  0.93 |

: Describe the table here. ^tab-scores

# Discussion

Say what the results mean and where they stop.

# Conclusion

Say what the reader should remember.
`;
