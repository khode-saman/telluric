`site/assets/viem.js` is viem 2.58.15 (MIT), bundled so the site loads no third-party script at run time:

```sh
npm i viem@2.58.15 esbuild
npx esbuild site/vendor/viem-entry.js --bundle --minify --format=esm --target=es2022 --legal-comments=eof --outfile=site/assets/viem.js
```
