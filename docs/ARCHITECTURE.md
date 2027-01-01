[← На главную (README)](../README.md) · [Журнал 41 итерации](README.md) · [Ответы к практике 2](PRACTICE_2_ANSWERS.md)

# 🏗️ Архитектура «Пиксельных гонок»

> Схема реального устройства игры (TypeScript + Phaser 4 + Vite + Firebase + Яндекс Метрика).

**Содержание:**
1. [Из чего состоит игра](#1-из-чего-состоит-игра) — модули, сцены и зависимости.
2. [Состояния гонки](#2-состояния-гонки) — жизненный цикл заезда от старта до финиша.
3. [Один кадр гонки](#3-один-кадр-гонки) — порядок вызовов в `update()`.

---

## 1. Из чего состоит игра

Сплошная стрелка — запускает сцену. Пунктирная — читает данные, настройки или сервисы.

```mermaid
flowchart LR
  subgraph START["1 · Запуск и сервисы"]
    main["main.ts<br/>шрифты, старт сервисов"] --> config["config.ts<br/>Phaser + resize"]
    main -.-> analytics["analytics.ts<br/>Яндекс Метрика (track)"]
    main -.-> lb["leaderboard.ts + firebase.ts<br/>Топ-3 (Firestore + локальный кэш)"]
  end

  subgraph SCENES["2 · Сцены Phaser"]
    Menu["MenuScene<br/>главный экран, правила,<br/>рекорды, тренажёр"]
    Shop["ShopScene<br/>гараж (15 машин)"]
    Game["GameScene<br/>гонка, трафик, HUD, кокпит"]
  end

  subgraph DATA["3 · Баланс и данные"]
    Conf["gameConfig.ts<br/>GAME_CONFIG"]
    Levels["levels.ts<br/>5 уровней + Фаза 2"]
    Cars["cars.ts<br/>15 машин игрока"]
    Mob["mobileControls.ts<br/>ПК / портретный телефон"]
  end

  subgraph ASSETS["4 · Графика и звук"]
    Pixel["pixelArt.ts<br/>дорога, фары, трафик, искры"]
    World["roadworks.ts · buildings.ts<br/>roadDecals.ts · src/assets/"]
    Sfx["soundEffects.ts<br/>Web Audio: SFX + 3 мелодии"]
  end

  config --> Menu
  Menu -- "1–5 / карточка" --> Game
  Menu -- "G / Гараж" --> Shop
  Shop -- "Enter / В ГОНКУ" --> Game
  Shop -- "Esc / В меню" --> Menu
  Game -- "M — в гараж" --> Shop
  Game -- "Q — в меню" --> Menu

  Menu -.-> Levels
  Menu -.-> Cars
  Menu -.-> lb
  Menu -.-> Sfx
  Shop -.-> Cars
  Shop -.-> Sfx
  Game -.-> Conf
  Game -.-> Levels
  Game -.-> Cars
  Game -.-> Mob
  Game -.-> Pixel
  Game -.-> World
  Game -.-> Sfx
  Game -.-> lb
  Game -.-> analytics
```

### Основные модули проекта

| Модуль | Ответственность |
|---|---|
| `src/main.ts`, `src/game/config.ts` | Инициализация шрифтов (`Unbounded`, `Exo 2`), запуск Phaser, адаптивный `resize`, подключение сервисов |
| `src/game/MenuScene.ts` | Главный экран: 5 карточек уровней (последовательное открытие 1→4 + бонус 5), вкладки «Рекорды», «Правила», «Help + тренажёр» и смена ника |
| `src/game/ShopScene.ts` | Гараж: витрина из 15 машин, листание стрелками и свайпом, сохранение выбора |
| `src/game/GameScene.ts` | Основная гонка: управление (клавиатура + сенсорные кнопки), трафик с поворотниками, занос на льду, фазы, финиш, HUD |
| `src/game/gameConfig.ts` | Единый объект `GAME_CONFIG` со всеми параметрами баланса (скорость, нитро, жизни, Фаза 2, лёд, дорожные работы) |
| `src/game/levels.ts` | Конфигурация 5 уровней (Шоссе, Пустыня, Ремонт, Зима, Новый год), прогресс открытия и функция `withPhase2()` |
| `src/game/cars.ts` | Каталог 15 машин (`*_top.png` и `*_select.png`), бонус скорости болида, узкая тень питбайка и `loadCarAssets()` |
| `src/game/pixelArt.ts` | Процедурная генерация текстур в кэш Phaser: полотно дороги, бордюры, тени, фары, поворотники, конусы, базовые машины |
| `src/game/roadworks.ts`, `buildings.ts`, `roadDecals.ts` | Участки дорожных работ, 5 наборов придорожных построек, детали асфальта, лёд/снег и конфетти |
| `src/game/soundEffects.ts` | Процедурный звук на Web Audio API: SFX (нитро, тормоз, лёд, удары), UI-клики и 3 8-битные мелодии |
| `src/game/mobileControls.ts` | Разделение режимов экрана по ориентации: горизонтальный ПК (`960×640`) и портретный телефон (`540 × [820..1180]`) |
| `src/game/leaderboard.ts`, `firebase.ts`, `nicknameModal.ts` | Таблица Топ-3 (онлайн-чтение 15 слотов Firestore + постоянное локальное сохранение) и окно ника с пропуском |
| `src/analytics.ts` | Единая отказоустойчивая обёртка `track()` для Яндекс Метрики (`114791823`, 8 JS-событий) |

---

## 2. Состояния гонки

Поле `state` в `GameScene`. Все переходы между уровнями и перезапуски идут через единую функцию `goToLevel()`.

```mermaid
stateDiagram-v2
  direction LR
  state "Подсказка<br/>(уровни 3 и 4)" as tutorial
  state "Отсчёт 3–2–1–GO!" as countdown
  state "Гонка" as racing
  state "Пауза / Помощь" as paused
  state "Авария" as crashed
  state "Финиш" as finished

  [*] --> tutorial: есть подсказка
  [*] --> countdown: без подсказки
  tutorial --> countdown: Enter / клик
  countdown --> racing: прошло 3 с
  countdown --> paused: Esc / H
  racing --> paused: Esc / H
  paused --> racing: Esc / H
  racing --> crashed: жизни = 0
  racing --> finished: пересёк финиш
  paused --> [*]: R — заново · Q — меню
  crashed --> [*]: R — заново · M — гараж · Q — меню
  finished --> [*]: Enter — след. уровень · R / M / Q
```

---

## 3. Один кадр гонки

Пока `state === 'racing'`, метод `update()` (~60 раз/с) последовательно обновляет все подсистемы, читая параметры из `GAME_CONFIG` и активных правил уровня (`rules`).

```mermaid
flowchart TB
  subgraph P["1 · Игрок и физика"]
    direction LR
    A["updateSpeed<br/>газ, тормоз, нитро (до 215 км/ч)"] --> B["steer<br/>руль + инерция заноса на льду"]
  end

  subgraph W["2 · Мир и трафик"]
    direction LR
    C["scrollWorld<br/>дорога, декорации, снег,<br/>удаление за экраном"] --> D["updateTrafficAvoidance<br/>поворотники, объезд, дистанция"]
    D --> E["spawnObstacles & spawnRoadworks<br/>конусы, трафик, лёд, ремонт"]
  end

  subgraph R["3 · Проверки и события"]
    direction LR
    F["checkCollisions<br/>удар: −1 жизнь, искры, SFX<br/>или занос на льду"] --> G["checkPhase<br/>вечерняя Фаза 2 с середины<br/>(2-й уровень)"]
    G --> H["checkFinish<br/>финиш, запись в Топ-3,<br/>телеметрия"]
  end

  subgraph U["4 · Экран и отклик"]
    direction LR
    I["updateHud & VFX<br/>спидометр, жизни, нитро, фары,<br/>прогресс, сенсорный кокпит"]
  end

  P --> W --> R --> U
```

### Кто за какое состояние отвечает

| Шаг / функция | Что изменяет |
|---|---|
| `updateSpeed`, `steer` | Текущую скорость, таймеры нитро, наклон и позицию машины игрока (с учётом ледяного заноса на 4-м уровне) |
| `scrollWorld` | Пройденный путь, сдвиг `TileSprite` дороги, позиции препятствий/декораций/снега; вызывает `destroy()` за границей экрана |
| `updateTrafficAvoidance` | Поворотники, плавные перестроения машин трафика в движении вокруг препятствий и безопасную дистанцию |
| `spawnObstacles`, `spawnRoadworks` | Список препятствий, пятен льда/снега и перекрытых участков дорожных работ |
| `checkCollisions` | Жизни, скорость, таймер неуязвимости, искры, звуки удара; при `0` жизней — переход в `crashed` и `track('game_over')` |
| `checkPhase` | Переход в Фазу 2 (`rules = withPhase2(level)`), вечернее затемнение трассы, усиление фар и `track('phase_2_reached')` |
| `checkFinish` | Переход в `finished`, сохранение рекорда (локально и в Firestore), отправка `track('level_finish')` |
| Пауза (`Esc`) / Помощь (`H`) | Переход в `paused`, пауза музыки/SFX, а при продолжении — сдвиг всех активных таймеров на длительность паузы |
| `goToLevel` | Единый перезапуск сцены или переход на следующий уровень с очисткой буфера клавиш `forgetKeyPresses()` |
