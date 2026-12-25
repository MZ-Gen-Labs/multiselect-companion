# MultiSelect Companion

An unofficial companion for [Multiselect for YouTube™](https://chromewebstore.google.com/detail/multiselect-for-youtube/gpgbiinpmelaihndlegbgfkmnpofgfei). Install the original extension first. This project is independent of YouTube and the original extension’s developer. The extension controls are currently in Japanese. [日本語](README.ja.md)

On a supported YouTube page (including Home, search results and watch history), use the original extension to select videos. The companion lets you preview the selection, copy titles or links, filter by title or channel, export a list, and restore selections in the current browser session. When selection mode and the navigation guard are on, clicking a course or playlist card does not leave the page. It does not add videos to a queue, Watch Later, or a playlist.

A one-time guide opens on a new install, not on updates. Choose “Agree and enable” only if you want the companion, or close the guide and decide later in its popup. Reload an already-open YouTube list and switch on selection mode in the original extension. When the companion is off, it does not change the original controls. Selection recovery is a separate, off-by-default option.

## Develop and test

Use Node.js 24.15 or newer in the 24.x series and Chrome 127 or newer.

```sh
npm ci
npm test
npm run build
```

For development only, open `chrome://extensions`, enable Developer mode, and load the generated `dist/` directory as an unpacked extension. The original extension must be enabled separately. Both extensions depend on the YouTube page layout and may need updates when it changes.

See [privacy](PRIVACY.md) and [contributing](CONTRIBUTING.md).

## License

[MIT](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md). The repository does not include the original extension.
