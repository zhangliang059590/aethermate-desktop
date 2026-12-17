#!/bin/zsh
export PATH="$HOME/.nvm/versions/node/v24.16.0/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
export NODE_USE_SYSTEM_CA=1
cd "$(dirname "$0")"
npm start
