# Orbital Wars

Браузерная игра о семи вахтах на лунной орбите.
Вы командуете «Инеем». В начале вахты противник где-то за пределами карты наблюдений.
Каждый приказ расходует бортовое время. Ещё один обзор может уточнить обстановку или стоить последней попытки.

![Рубка «Инея» после двух обзоров в миссии «Тихая орбита»](docs/watch.png)

## Запуск

Откройте [site/index.html](site/index.html) в браузере или запустите статический сервер из корня репозитория.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory site
```

Перейдите на [localhost:8000](http://localhost:8000/).
Сборка, установка пакетов и серверная часть игре не нужны.
Для сохранения прогресса возвращайтесь на тот же адрес в том же браузере.
У локального файла, localhost и сайта на GitHub Pages отдельные хранилища.

## Диздоки

- [Вахта и управление](docs/game.md) — игровой цикл, рубка, время, карта, отчёты и ограничения модели.
- [Кампания](docs/missions.md) — семь миссий, условия победы, рекорды и проверка баланса.
- [Архив](docs/archive/README.md) — ранние концепты, схемы и макет интерфейса.

При расхождении приоритет у работающей игры в `site/` и проверок в `tests/`.

## Разработка

| Файл | Назначение |
| --- | --- |
| [mission.js](site/mission.js) | Сценарии, состояние вахты, события и результаты приказов |
| [campaign.js](site/campaign.js) | Очки, открытие миссий и localStorage |
| [bridge.js](site/bridge.js) | Меню, рубка, ввод и итоги |
| [view.js](site/view.js) | Орбиты, камера, освещение и небесная сфера |
| [flight.js](site/flight.js), [models.js](site/models.js) | Движение, модели и анимация событий |
| [index.html](site/index.html), [style.css](site/style.css) | Разметка и адаптивная вёрстка |

Проверки запускаются из корня. В CI используется Node.js 24.

```sh
node --test tests/*.test.cjs
node tests/balance.cjs
```

Вторая команда отдельно проверяет баланс миссий 5–7 на 900 000 симуляций.
Для обычной проверки изменений достаточно первой.

## GitHub Pages

1. Создайте пустой репозиторий на GitHub и отправьте в него ветку `main`.

   ```sh
   git remote add origin https://github.com/OWNER/REPOSITORY.git
   git push -u origin main
   ```

2. В **Settings → Pages → Build and deployment → Source** выберите **GitHub Actions**.
3. В **Actions → GitHub Pages** запустите **Run workflow** для `main`, если первый запуск уже прошёл до включения Pages.
4. Откройте адрес из шага публикации. Для обычного репозитория это `https://OWNER.github.io/REPOSITORY/`.

Подставьте владельца и имя репозитория вместо `OWNER` и `REPOSITORY`.
[Workflow](.github/workflows/pages.yml) проверяет JavaScript и тесты в pull request и при обновлении `main`.
После успешной проверки `main` на сайт попадает только содержимое `site/`.
Все ссылки на игровые ресурсы относительные.

[Настройка Pages через GitHub Actions](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

## Графика

[FullMoon2010.jpg](https://commons.wikimedia.org/wiki/File:FullMoon2010.jpg) — Gregory H. Revera,
[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
В игре и на снимке рубки применены кадрирование, коррекция цвета и освещения.
Изменённое изображение Луны распространяется под той же лицензией.
