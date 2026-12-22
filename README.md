# Data Science Python Pack (ty + Jupyter + Ruff)

VS Code Extension Pack для Data Science с быстрым Rust-LSP **`ty`** от Astral, полной поддержкой Jupyter (`.ipynb`), форматированием через **`Ruff`** и корректным Semantic Highlighting.

## Состав бандла

| Расширение | ID | Назначение |
| :--- | :--- | :--- |
| **Python** | `ms-python.python` | Интерпретаторы (`venv`/`conda`/`uv`), отладка |
| **ty** | `astral-sh.ty` | Быстрый Rust Python LSP, типизация и Semantic Highlighting в `.py` и `.ipynb` |
| **Jupyter** | `ms-toolsai.jupyter` | Работа с `.ipynb`, ядра, Variable Explorer, рендереры |
| **Ruff** | `charliermarsh.ruff` | Линтер и форматтер для `.py` и `.ipynb` |
| **Data Wrangler** | `ms-toolsai.datawrangler` | Табличный просмотр и анализ DataFrame / CSV / Parquet |
| **Rainbow CSV** | `mechatroner.rainbow-csv` | Подсветка колонок и SQL-запросы в `.csv`/`.tsv` |
| **Even Better TOML** | `tamasfe.even-better-toml` | Подсветка и валидация `pyproject.toml` |
| **YAML** | `redhat.vscode-yaml` | Подсветка и схемы для YAML-конфигов |

## Быстрая установка на новый компьютер

При установке `.vsix` VS Code автоматически подтянет все 8 расширений из Marketplace.

### Windows (PowerShell)

```powershell
Invoke-WebRequest -Uri "https://github.com/yosuke-yuikimatsu/vscode-ds-pack/releases/latest/download/vscode-ds-pack.vsix" -OutFile "$env:TEMP\vscode-ds-pack.vsix"
code --install-extension "$env:TEMP\vscode-ds-pack.vsix"
```

### macOS / Linux

```bash
curl -fsSL -o /tmp/vscode-ds-pack.vsix "https://github.com/yosuke-yuikimatsu/vscode-ds-pack/releases/latest/download/vscode-ds-pack.vsix"
code --install-extension /tmp/vscode-ds-pack.vsix
```

### Через GitHub CLI

```bash
gh release download --repo yosuke-yuikimatsu/vscode-ds-pack -p "vscode-ds-pack.vsix" -O vscode-ds-pack.vsix --clobber
code --install-extension vscode-ds-pack.vsix
```

## Оффлайн-установка без Marketplace (macOS Apple Silicon — `darwin-arm64`)

Полный архив со всеми `.vsix` и их зависимостями (без `Pylance`, так как используется `ty`) доступен в GitHub Releases:

```bash
curl -fsSL -o vscode-ds-offline-darwin-arm64.zip \
  "https://github.com/yosuke-yuikimatsu/vscode-ds-pack/releases/latest/download/vscode-ds-offline-darwin-arm64.zip"
unzip vscode-ds-offline-darwin-arm64.zip
bash vscode-ds-offline-darwin-arm64/install.sh
```

> Собрать оффлайн-архив под любую платформу (`darwin-arm64`, `win32-x64`, `linux-x64`) можно через GitHub Actions (**Build Offline Bundle** -> `Run workflow`) или локально: `node scripts/build-offline-bundle.mjs --platform darwin-arm64`.

## Рекомендуемый `settings.json`

Скопируйте настройки из файла [`settings.json`](./settings.json) в ваш пользовательский `settings.json` VS Code, чтобы:
- отключить встроенный Pylance (чтобы не конфликтовал с `ty`);
- включить Semantic Highlighting в `.py` и `.ipynb`;
- настроить `Ruff` как форматтер по умолчанию.

## Сборка и выпуск новой версии

Локальная сборка `.vsix`:

```bash
npx --yes @vscode/vsce package -o vscode-ds-pack.vsix
```

Автоматическая сборка и публикация релиза на GitHub (через GitHub Actions):

1. Обновите `version` в `package.json` и добавьте запись в `CHANGELOG.md`.
2. Закоммитьте изменения и запушьте тег:
   ```bash
   git tag v1.0.1
   git push origin main --tags
   ```
