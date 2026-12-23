# 飞书个人文档库

使用本机 ~/.local/bin/lark-cli，不需要列举共享知识库。检查授权时只检查下列权限，不打印账号密钥。

```sh
lark-cli auth check --scope 'docx:document:create docx:document:readonly docx:document:write_only docs:document.media:upload' --json
```

短缺时仅请求必要的文档创建、回读、写入和图片上传权限。按 lark-cli auth login --help 的设备授权流程让用户本人完成，设备码仅保存在本机受保护位置，不展示或写入文档。若不可授权，保留本地文件并报告位置，勿切换到其他账号或文件夹。

~/.local/share/bili-study/receipts 下的记录按 BV 和分集区分。pending=create 表示创建返回未确认，先核对个人文档库同名文档。pending=文件名 表示插图结果不确定，回读已有文档检查图片。不要删除回执盲目重试，不覆盖旧文档。文档已创建但未回读成功时，给出链接并注明尚未验证。
