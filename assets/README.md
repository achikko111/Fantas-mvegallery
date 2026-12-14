# 作品图片放置说明

当前 6 个作品使用 `data.js` 中 `palette` 生成的程序化占位纹理。

替换为你自己的图片时：

1. 将图片放到本目录，例如 `01.jpg`、`02.jpg` …… `06.jpg`（建议竖向 4:5，宽度 ≥ 1200px，JPG）。
2. 打开 `../data.js`，把对应作品的 `image: ''` 改成 `image: './assets/01.jpg'`。
3. 提交并推送，GitHub Pages 会自动更新。

图片文件名可以是任意名称，只要 `image` 字段里的路径与实际文件一致。
五处会同时更新：WebGL 主画面、缩略图 minimap、Grid 视图、详情页 hero、转场 overlay。
