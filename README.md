# Matt An

[seulch.github.io](https://seulch.github.io/) is a static portfolio hosted on GitHub Pages. The site is published from the root of `main`. There is no build step.

## Local preview

Run `python3 -m http.server 8000 --bind 127.0.0.1` from this directory and open [localhost:8000](http://127.0.0.1:8000).

## Editing

- Update the introduction, project cards, project details, and contact links in `index.html`. Match each card's link to the corresponding detail section ID so deep links work with and without JavaScript.
- The responsive layouts and color themes live in `style.css`. The project dialogs, network example, and other controls live in `app.js`. The ray-casting demo is a standalone custom element in `maze.js`.
- The illustrations in `images/` are original AI-generated WebP assets. The interactive examples were made for this portfolio to illustrate the project concepts.
- DM Sans and Caveat are served locally. Their SIL Open Font Licenses are included in `fonts/`.
