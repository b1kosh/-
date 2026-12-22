const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = 3030;

const db = path.join(__dirname, "data", "users.json");

fs.mkdirSync(path.dirname(db), { recursive: true });

if (!fs.existsSync(db)) {
    fs.writeFileSync(db, "[]");
}

function getUsers() {
    return JSON.parse(
        fs.readFileSync(db, "utf8").replace(/^\uFEFF/, "")
    );
}

function saveUsers(users) {
    fs.writeFileSync(db + ".tmp", JSON.stringify(users, null, 4));
    fs.renameSync(db + ".tmp", db);
}

function newStats() {
    return {
        level: 1,
        best: 0,
        kills: 0,
        money: 0,
        deaths: 0,
        bosses: 0,
        wins: 0,
        weapon: 0,
        weapons: [0],
        damage: 0,
        speed: 0,
        health: 0
    };
}

function validStats(s) {
    if (!s || typeof s !== "object") return false;

    for (const key of Object.keys(newStats())) {
        if (key === "weapons") continue;

        if (
            !Number.isSafeInteger(s[key]) ||
            s[key] < 0 ||
            s[key] > 100000000
        ) return false;
    }

    return (
        s.level >= 1 &&
        s.level <= 20 &&
        s.best <= 20 &&
        s.damage <= 10 &&
        s.speed <= 10 &&
        s.health <= 10 &&
        Array.isArray(s.weapons) &&
        s.weapons.length <= 4 &&
        s.weapons.includes(0) &&
        s.weapons.includes(s.weapon) &&
        s.weapons.every(x => [0, 1, 2, 3].includes(x))
    );
}

function publicUser(user) {
    return {
        username: user.username,
        role: user.role,
        blocked: user.blocked,
        stats: user.stats
    };
}

app.use(express.json({ limit: "1mb" }));

app.use(session({
    secret: crypto.randomBytes(32).toString("hex"),
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: "strict",
        maxAge: 86400000
    }
}));

app.use(express.static(path.join(__dirname, "public")));

function auth(req, res, next) {
    const user = getUsers().find(
        u => u.username === req.session.username
    );

    if (!user || user.blocked) {
        return res.status(401).json({
            error: "Необходима авторизация"
        });
    }

    req.player = user;
    next();
}

function admin(req, res, next) {
    if (req.player.role !== "admin") {
        return res.status(403).json({
            error: "Нет доступа"
        });
    }

    next();
}

// Регистрация

app.post("/api/register", (req, res) => {
    const { username, password } = req.body;

    if (
        typeof username !== "string" ||
        !/^[a-zA-Zа-яА-ЯёЁ0-9_]{3,20}$/.test(username)
    ) {
        return res.status(400).json({
            error: "Логин должен содержать от 3 до 20 символов"
        });
    }

    if (
        typeof password !== "string" ||
        password.length < 8 ||
        Buffer.byteLength(password) > 72
    ) {
        return res.status(400).json({
            error: "Пароль от 8 символов, максимум 72 байта"
        });
    }

    const users = getUsers();

    if (users.some(u =>
        u.username.toLowerCase() === username.toLowerCase()
    )) {
        return res.status(400).json({
            error: "Пользователь уже существует"
        });
    }

    const user = {
        username,
        password: bcrypt.hashSync(password, 10),
        role: users.length === 0 ? "admin" : "player",
        blocked: false,
        createdAt: new Date().toISOString(),
        stats: newStats()
    };

    users.push(user);
    saveUsers(users);

    req.session.username = username;

    res.json(publicUser(user));
});

// Авторизация

app.post("/api/login", (req, res) => {
    const { username, password } = req.body;

    if (
        typeof username !== "string" ||
        typeof password !== "string"
    ) {
        return res.status(400).json({
            error: "Введите логин и пароль"
        });
    }

    const user = getUsers().find(
        u => u.username.toLowerCase() === username.toLowerCase()
    );

    if (!user || !bcrypt.compareSync(password, user.password)) {
        return res.status(401).json({
            error: "Неверный логин или пароль"
        });
    }

    if (user.blocked) {
        return res.status(403).json({
            error: "Аккаунт заблокирован"
        });
    }

    req.session.username = user.username;

    res.json(publicUser(user));
});

// Текущий пользователь

app.get("/api/me", auth, (req, res) => {
    res.json(publicUser(req.player));
});

// Выход

app.post("/api/logout", (req, res) => {
    req.session.destroy(() => {
        res.json({ success: true });
    });
});

// Сохранение прогресса

app.post("/api/save", auth, (req, res) => {
    const users = getUsers();

    const player = users.find(
        u => u.username === req.session.username
    );

    if (!validStats(req.body.stats)) {
        return res.status(400).json({
            error: "Некорректные данные"
        });
    }

    player.stats = req.body.stats;
    saveUsers(users);

    res.json({ success: true });
});

// Таблица лидеров

app.get("/api/ranking", auth, (req, res) => {
    const ranking = getUsers()
        .filter(u => !u.blocked)
        .map(publicUser)
        .sort((a, b) =>
            b.stats.best - a.stats.best ||
            b.stats.kills - a.stats.kills
        );

    res.json(ranking);
});

// Получение пользователей

app.get("/api/admin/users", auth, admin, (req, res) => {
    res.json(getUsers().map(publicUser));
});

// Блокировка

app.post("/api/admin/block", auth, admin, (req, res) => {
    const users = getUsers();

    const user = users.find(
        u => u.username === req.body.username
    );

    if (!user || user.role === "admin") {
        return res.status(400).json({
            error: "Нельзя выполнить действие"
        });
    }

    user.blocked = !user.blocked;

    saveUsers(users);

    res.json({ success: true });
});

// Экспорт

app.get("/api/admin/export", auth, admin, (req, res) => {
    res.download(db, "deadshift_backup.json");
});

// Импорт

app.post("/api/admin/import", auth, admin, (req, res) => {
    const users = getUsers();
    const imported = req.body.users;

    if (!Array.isArray(imported)) {
        return res.status(400).json({
            error: "Неверный формат файла"
        });
    }

    let count = 0;

    for (const u of imported) {
        if (
            !u ||
            typeof u.username !== "string" ||
            !/^[a-zA-Zа-яА-ЯёЁ0-9_]{3,20}$/.test(u.username) ||
            typeof u.password !== "string" ||
            !/^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/.test(u.password) ||
            !validStats(u.stats)
        ) continue;

        if (users.some(x =>
            x.username.toLowerCase() === u.username.toLowerCase()
        )) continue;

        users.push({
            username: u.username,
            password: u.password,
            role: "player",
            blocked: Boolean(u.blocked),
            createdAt: new Date().toISOString(),
            stats: u.stats
        });

        count++;
    }

    saveUsers(users);

    res.json({ count });
});

app.listen(PORT, "127.0.0.1", () => {
    console.log("================================");
    console.log("       DEADSHIFT SERVER");
    console.log("    http://localhost:3030");
    console.log("================================");
});