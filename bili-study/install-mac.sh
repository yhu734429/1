#!/bin/sh
set -eu
cd "$(dirname "$0")"
dest="$HOME/.codex/skills/bili-study"
node=/Applications/ChatGPT.app/Contents/Resources/node
test -f "$dest/scripts/video.cjs"
test -f "$dest/SKILL.md"
"$node" --check scripts/video.cjs
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | "$node" scripts/video.cjs | grep -q '"video_subtitles"'
umask 077
base="$HOME/.local/share/bili-study/backups"
mkdir -p "$base"
backup=$(mktemp -d "$base/bili-study.XXXXXXXX")
cp -R "$dest/." "$backup/"
echo "备份 $backup"
for file in scripts/video.cjs SKILL.md agents/openai.yaml references/example.json; do
 tmp=$(mktemp "$dest/$file.XXXXXXXX")
 cp "$file" "$tmp"
 mv "$tmp" "$dest/$file"
 cmp "$file" "$dest/$file"
done
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | "$node" "$dest/scripts/video.cjs" | grep -q '"video_subtitles"'
echo '已安装，请重启 ChatGPT 后新建对话。'
