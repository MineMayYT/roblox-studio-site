# Roblox Code Learn

Русскоязычный справочник классов Roblox Engine. Данные получает scripts/update-data.ts из официальных Markdown-документов Roblox.

## Локальный запуск

    npm install
    npm run update:data
    npm run dev

Откройте http://localhost:3000. Для production: 
pm run build и 
pm start.

## Источник данных

Classes.txt — единственный источник списка. Добавление нового класса требует добавления строки и повторного запуска 
pm run update:data. Скрипт запрашивает https://create.roblox.com/docs/reference/engine/classes/{ClassName}.md, сохраняет Markdown в data/raw/, извлекает summary, наследование, свойства, методы, события и примеры, затем пишет кэш в data/classes.json.

Перевод подключается через DEEPL_AUTH_KEY или GOOGLE_TRANSLATE_API_KEY. Без ключа сохраняется официальный английский текст.

## Еженедельное обновление

Workflow .github/workflows/update-data.yml запускает сборщик по понедельникам.

## Развёртывание

    npm ci
    npm run update:data
    npm run build
    npm start
