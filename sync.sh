set -eu
dir=$(mktemp -d)
export RUNNER_TEMP="$dir"
git clone -q --depth 1 -b archive https://github.com/sezertrk/iett.git "$dir/repo"
cp "$dir/repo/record.json" "$dir/"
node --use-env-proxy collect.cjs
node -e 'if(!require(process.env.RUNNER_TEMP+"/record.json").checked.length)process.exit(1)'
cd "$dir/repo"
mv ../record.json .
git add record.json
git -c user.name=Codex -c user.email=codex@localhost commit -qm 'Sefer arşivi taraması'
git push origin archive
