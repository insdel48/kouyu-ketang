# 口语小课堂

给一年级孩子在家练英语口语：打开就是广州版《英语口语》一年级上册的课本原页（平板两页摊开、手机一页），在书页上点读、听整页、跟读录音逐词打分（可遮住背）、分角色表演；另有单词游戏（读记写用练）。

- 打分在手机/平板本机完成（Zipformer 英语识别模型，浏览器里运行，边读边认），不需要联网到国外服务；模型从魔搭国内镜像下载（约 75MB，固定版本），识别库随网页发布，第一次约 1–2 分钟，之后离线可用。
- 课文按 2026 年在用的广州版课本（广州出版社），文字以逐句中英对照为准，故事里谁说哪句按课本页面核对。
- 读音由本机 Qwen3-TTS 生成：`tools/make-voices.py` 给每个角色造一段参考声音，`tools/tts.py` 按角色克隆生成并用 Qwen3-ASR 听写核对。
- 课本内容由 `tools/build-book.py` 生成 `data/book.json`；改完依次运行它、`tools/tts.py`、`node tools/check.mjs`。
- 课本页面图只以加密文件发布，不收录原版录音。

## 电子课本
- 页面图来自网上的扫描本（较早印次），`tools/book-fetch.py` 下载到 `tools/book-src/`（不进仓库）；与 2026 版不同的字由 `tools/book-patch.py` 按 `tools/patches.json` 在图上改过来。
- 课本图片只给自己家看：`tools/book-encrypt.mjs` 加密成 `book/NN.bin`，钥匙在 `tools/.book-key`（不进仓库），用“家庭链接” `…/#k=钥匙` 打开一次后设备记住。
- 书页上的可点区域：`tools/book-spots.py` 用系统文字识别（`tools/ocr.swift`）自动对位，人工修正写在 `tools/spots-fix.json`，结果 `tools/spots.json` 由 `tools/build-book.py` 并进课本数据。
