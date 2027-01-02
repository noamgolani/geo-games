from ui import (
    AWAKE,
    BUTTON,
    CREDIT,
    FIGURE,
    HEIGHT,
    INK,
    LINE,
    MUTED,
    PAPER,
    SHEET,
    SIDE,
    STATUS,
    STRONG,
    TITLE,
    UNIT,
    WIDTH,
    Screen,
    Sheet,
    over,
    picture,
    save,
)

CITY_KM = 732.2
SHOTS = {
    True: "e2e/neighbourhoods.spec.ts-snapshots/neighbourhoods-awake-many-linux.png",
    False: "e2e/snapshots.spec.ts-snapshots/many-named-english-linux.png",
}
WORDS = {
    True: {
        "close": "סגירה",
        "send": "שליחת הקישור",
        "refresh": "רענון",
        "leave": "עזיבת הלוח",
        "normal": "רגיל",
        "hard": "מצב קשה",
        "km": "ק״מ",
        "rest": "רחובות · %",
        "name": "כינוי",
        "day": "שיחקו לאחרונה",
        "you": "אתם",
        "remove": "הסרה",
        "removing": "הסרת משתתפים",
        "done": "סיום",
        "report": "לדיווח על כינוי פוגע: [כתובת לפנייה]",
        "footer": ["התחלה מחדש", "לוח חברים", "שיתוף"],
        "credit": "נתונים: עיריית תל אביב-יפו",
    },
    False: {
        "close": "Close",
        "send": "Send the link",
        "refresh": "Refresh",
        "leave": "Leave this board",
        "normal": "Normal",
        "hard": "Hard mode",
        "km": "km",
        "rest": "streets · %",
        "name": "Nickname",
        "day": "Last played",
        "you": "you",
        "report": "To report a nickname: [contact address]",
    },
}
IN_VIEW = (
    "כל מי שיש לו את הקישור יכול לראות את הלוח: את הכינוי שלכם, את התוצאה ואת היום האחרון "
    "ששיחקתם. התוצאה נשלחת בזמן המשחק. עדיף לא לכתוב שם מלא."
)
KEEP_TITLE = "מה אנחנו שומרים"
KEEP = [
    (
        "את הכינוי, את התוצאה ומתי נשלחה, ואת היום האחרון שבו פתחתם לוח, עם קוד אקראי למכשיר הזה. "
        "בלי אימייל, בלי מיקום ובלי רשימת הרחובות שלכם."
    ),
    (
        "כדי למנוע ניצול לרעה, כשפותחים לוח או מצטרפים אליו אנחנו שומרים גם קוד שנוצר מכתובת הרשת "
        "שלכם, ומוחקים אותו למחרת. את הכתובת עצמה אנחנו לא שומרים. חברת Cloudflare, שמפעילה את השרת "
        "שלנו, רואה את הכתובת שלכם כשאתם מתחברים."
    ),
    (
        "עזיבת לוח מוחקת את הכינוי שלכם בו, ועזיבת הלוח האחרון מוחקת גם את התוצאה. אם המכשיר אבד או "
        "שנתוני הדפדפן נמחקו, אי אפשר למחוק לבד: כתבו אל [כתובת לפנייה]."
    ),
    "אחרי 6 חודשים בלי תוצאה חדשה ובלי פתיחת לוח אנחנו מוחקים בעצמנו. גיבויים נשמרים עוד 7 ימים.",
]
FIVE = [
    ("דנה", "היום", 319.7, 851, 48.2, 97),
    ("שירה", "היום", 302.8, 757, 71.6, 158),
    ("יוסי", "אתמול", 148.9, 362, None, None),
    ("Maya", "28.12", 94.3, 214, None, None),
    ("סבתא של איתי", "19.12", 61.5, 120, 12.8, 21),
]
FIVE_EN = [
    ("Dana", "today", 319.7, 851, 48.2, 97),
    ("Shira", "today", 302.8, 757, 71.6, 158),
    ("יוסי", "yesterday", 148.9, 362, None, None),
    ("Maya", "28 Dec", 94.3, 214, None, None),
    ("סבתא של איתי", "19 Dec", 61.5, 120, 12.8, 21),
]
MANY = [
    "דנה",
    "יוסי",
    "Maya",
    "גל מהצפון",
    "רוני",
    "אבא של תמר",
    "Tom",
    "ליאור",
    "נועה 7",
    "עומר",
    "מיכל",
    "Dan R",
    "השכן מלמטה",
    "הילה",
    "אורי",
    "סבתא של איתי",
    "יעל",
    "Ben",
    "איתי",
    "מור",
    "כרמל",
    "שחר",
    "Lia",
    "תמר",
    "אלון",
    "רותם",
    "דודה מירה",
    "עידו",
    "Sam",
    "ענבר",
    "שירה",
    "השכנה מהקומה השלישית",
    "אלה",
    "הדר",
    "Kim",
    "יונתן",
    "מלך הסמטאות",
    "טל",
    "עדי",
    "Alex",
    "ליה",
    "אסף",
    "ספיר",
    "גיא",
    "אביגיל",
    "Ron",
    "נטע",
    "עמית",
    "זוהר",
    "שקד",
]
OWN = "שירה"


def percent(km):
    return int(1000 * km / CITY_KM) / 10


def label(rows, own=OWN, rtl=True):
    others = [row[0] for row in rows if row[0] != own][:2]
    if not others:
        return "רק אתם בינתיים"
    more = len(rows) - len(others)
    return ", ".join(others) + (f" ועוד {more}" if rtl else f" and {more} more")


def members():
    days = ["היום", "היום", "אתמול", "28.12", "היום", "24.12", "אתמול", "2.12"]
    rows = []
    for index, name in enumerate(MANY):
        km = round(498.6 * 0.93**index + 1.3, 1)
        hard = None if index % 3 == 1 else round(km * (0.2 + index % 5 * 0.11), 1)
        rows.append(
            (
                name,
                days[index % 8],
                km,
                round(km * 2.6),
                hard,
                hard and round(hard * 2.2),
            )
        )
    return rows


def english_game():
    screen = Screen(rtl=False)
    own = next(row for row in FIVE_EN if row[0] == "Shira")
    cells = [
        (f"{own[2]:.1f}", "km"),
        (f"{percent(own[2])}%", "of the city"),
        (f"{own[3]:,}", "of 2,445 streets"),
    ]
    for start, (figure, unit) in zip((16, 140, 263), cells, strict=True):
        screen.rect(start - 8, 142, 112, 60, PAPER)
        screen.text(start, 148, figure, FIGURE)
        screen.text(start, 177, unit, UNIT, MUTED)
    return picture(SHOTS[False]) + "".join(screen.parts)


def game(buttons=False):
    base = picture(SHOTS[True])
    if not buttons:
        return base
    words, screen = WORDS[True], Screen()
    screen.rect(0, 744, WIDTH, HEIGHT - 744, PAPER)
    screen.rect(0, 744, WIDTH, 1.5, INK)
    wide = (WIDTH - 2 * SIDE - 16) / 3
    for index, name in enumerate(words["footer"]):
        kind = "primary" if index == 2 else ""
        screen.button(SIDE + index * (wide + 8), 758, wide, name, kind)
    screen.text(WIDTH / 2, 814, words["credit"], CREDIT, MUTED, "center")
    return base + "".join(screen.parts)


def columns(rtl):
    ends = [WIDTH - SIDE - 104, WIDTH - SIDE - 4]
    return ([end - 88 for end in ends], "start") if rtl else (ends, "end")


def head(sheet):
    words, (places, side) = WORDS[sheet.rtl], columns(sheet.rtl)
    for at, mode in zip(places, ("normal", "hard"), strict=True):
        sheet.text(at, sheet.y, words[mode], (*STRONG[:1], 14, 20), align=side)
        sheet.text(at, sheet.y + 20, words["km"], UNIT, MUTED, side)
        sheet.text(at, sheet.y + 37, words["rest"], UNIT, MUTED, side)
    sheet.text(SIDE + 32, sheet.y, words["name"], (*STRONG[:1], 14, 20))
    sheet.text(SIDE + 32, sheet.y + 20, words["day"], UNIT, MUTED)
    sheet.y += 60
    sheet.rect(SIDE, sheet.y, WIDTH - 2 * SIDE, 1, INK)


def board(rows, rtl=True, own=OWN, starter=False, removing=False):
    words, sheet = WORDS[rtl], Sheet(rtl)
    (normal, hard), side = columns(rtl)
    sheet.top(label(rows, own, rtl), words["close"])
    sheet.y += 8
    if removing:
        sheet.buttons([(words["done"], "primary")])
    else:
        send = "primary" if len(rows) == 1 else ""
        sheet.buttons([(words["send"], send), (words["refresh"], "")])
    sheet.y += 16
    head(sheet)
    places = {}
    for index, (name, day, *scores) in enumerate(rows, 1):
        mine = name == own
        name_lines = sheet.lines(name, TITLE, 144)
        extra = 23 * (len(name_lines) - 1)
        places[name] = sheet.y
        if mine:
            sheet.rect(8, sheet.y + 1, WIDTH - 16, 63 + extra, AWAKE)
        sheet.text(SIDE + 4, sheet.y + 14, str(index), STATUS, MUTED)
        for line, part in enumerate(name_lines):
            wide = sheet.text(SIDE + 32, sheet.y + 11 + 23 * line, part, TITLE)
        if mine:
            tag = sheet.text(
                SIDE + 32 + wide + 14, sheet.y + 14, words["you"], (*STRONG[:1], 13, 18)
            )
            sheet.rect(
                SIDE + 32 + wide + 8, sheet.y + 13, tag + 12, 20, "none", INK, 1, 2
            )
        seen = sheet.text(SIDE + 32, sheet.y + 36 + extra, day, UNIT, MUTED)
        if removing and not mine:
            at = SIDE + 32 + seen + 16
            sheet.text(
                at, sheet.y + 37 + extra, words["remove"], BUTTON, underline=True
            )
        for at, km, streets in ((normal, *scores[:2]), (hard, *scores[2:])):
            if km is None:
                sheet.text(at, sheet.y + 12, "–", STRONG, MUTED, side)
                continue
            sheet.text(at, sheet.y + 12, f"{km:.1f}", STRONG, align=side)
            rest = f"{streets:,} · {percent(km)}%"
            sheet.text(at, sheet.y + 36, rest, UNIT, MUTED, side)
        sheet.y += 64 + extra
        sheet.rect(SIDE, sheet.y, WIDTH - 2 * SIDE, 1, LINE)
        sheet.rect(SIDE, sheet.y - 1, (WIDTH - 2 * SIDE) * scores[0] / CITY_KM, 3, INK)
    sheet.y += 16
    sheet.para(words["report"], 12, MUTED, STATUS)
    if removing:
        sheet.y -= 12
    else:
        remove = [(words["removing"], "")] if starter else []
        sheet.buttons([*remove, (words["leave"], "")])
    return sheet, places


def my_boards(rows, note="", retry=False):
    sheet = Sheet()
    sheet.top("הלוחות שלי", WORDS[True]["close"])
    if note:
        sheet.y += 4
        sheet.para(note, 16)
    for title in rows:
        sheet.text(SIDE, sheet.y + 12, title, TITLE)
        high = 48
        sheet.icon(
            WIDTH - SIDE - 16, sheet.y + high / 2 - 8, "M9 5L16 12L9 19", 16, thick=2.6
        )
        sheet.y += high
        sheet.rect(SIDE, sheet.y, WIDTH - 2 * SIDE, 1, LINE)
    if rows:
        sheet.y += 16
        sheet.para("קיבלתם קישור ללוח? פתחו אותו כדי להצטרף.", 16, MUTED)
    sheet.buttons([("ניסיון נוסף" if retry else "לוח חדש", "primary")])
    return sheet


def start():
    sheet = Sheet()
    sheet.top("לוח חדש", WORDS[True]["close"])
    sheet.y += 4
    sheet.field("הכינוי שלכם", "שירה", "עד 20 תווים")
    sheet.para(IN_VIEW, 4)
    sheet.details(KEEP_TITLE)
    sheet.y += 8
    sheet.buttons([("יצירת הלוח", "primary")])
    return sheet


def join(value="", note="", wrong=False, opened=False):
    sheet = Sheet()
    sheet.top("הצטרפות ללוח", WORDS[True]["close"])
    sheet.para("בלוח הזה 5 משתתפים.", 12, MUTED)
    sheet.field("הכינוי שלכם", value, note or "עד 20 תווים", wrong, focus=not value)
    sheet.para(IN_VIEW, 4)
    sheet.details(KEEP_TITLE, KEEP, opened)
    sheet.y += 8
    sheet.buttons([("הצטרפות", "primary")])
    return sheet


def message(title, body, *buttons):
    sheet = Sheet(pad=24)
    sheet.heading(title)
    sheet.para(body, 24)
    sheet.buttons(*buttons)
    return sheet


hebrew, english = game(), english_game()
save("01-entry", game(buttons=True))
over(
    "02-my-boards-empty",
    hebrew,
    my_boards(
        [],
        "אין לכם עדיין לוח. פתחו לוח, שלחו את הקישור לחברים, וראו מי מכיר יותר רחובות.",
    ),
)
family = [("סבתא של איתי",), ("Maya",), (OWN,)]
over("03-my-boards-two", hebrew, my_boards([label(FIVE), label(family)]))
over("04-start", hebrew, start())
over(
    "05-start-link",
    hebrew,
    message(
        "הלוח מוכן",
        "שלחו את הקישור לחברים. כל מי שיש לו את הקישור יכול לראות את הלוח ולהצטרף אליו.",
        [("שליחת הקישור", "primary"), ("העתקת הקישור", "")],
        [("אל הלוח", "")],
    ),
)
over("06-join", hebrew, join())
over("07-join-what-we-keep-open", hebrew, join(opened=True))
over("08-board-five", hebrew, board(FIVE)[0])
alone = [row for row in FIVE if row[0] == OWN]
over("08b-board-only-you", hebrew, board(alone)[0])
over("09-board-five-english", english, board(FIVE_EN, False, "Shira")[0])
long, places = board(members())
stuck = Sheet()
stuck.top(label(members()), WORDS[True]["close"])
head(stuck)
over("10-board-long-at-own-row", hebrew, long, scrolled=places[OWN] - 381, pinned=stuck)
save(
    "11-board-fifty-whole",
    f'<rect width="{WIDTH}" height="{long.y + 24}" fill="{SHEET}"/>'
    + "".join(long.parts),
    long.y + 24,
)
over("12-board-starter", hebrew, board(FIVE, starter=True)[0])
over("12b-board-starter-removing", hebrew, board(FIVE, removing=True)[0])
over(
    "12c-remove-question",
    hebrew,
    message(
        "להסיר את יוסי מהלוח?",
        "הכינוי והתוצאה של יוסי יימחקו מהלוח, ומאותו מכשיר כבר אי אפשר יהיה להצטרף אליו שוב. "
        "המשחק של יוסי לא ישתנה.",
        [("להסיר", "danger"), ("ביטול", "")],
    ),
)
over(
    "13-leave-question",
    hebrew,
    message(
        "לעזוב את הלוח?",
        "הכינוי שלכם יימחק מהלוח. זה הלוח האחרון שלכם, ולכן גם התוצאה תימחק מהשרת. "
        "המשחק במכשיר הזה לא ישתנה.",
        [("לעזוב", "danger"), ("ביטול", "")],
    ),
)
over(
    "14-cannot-be-reached",
    hebrew,
    my_boards(
        [],
        "אי אפשר להגיע ללוחות כרגע. נסו שוב עוד רגע. המשחק שלכם שמור כאן.",
        retry=True,
    ),
)
over("15-name-taken", hebrew, join("דנה", "הכינוי הזה כבר תפוס בלוח", wrong=True))
over(
    "16-board-full",
    hebrew,
    message(
        "הלוח מלא",
        "בלוח הזה כבר יש 50 משתתפים. אפשר להצטרף אם מישהו עוזב, או לפתוח לוח חדש.",
        [("לוח חדש", "primary"), ("סגירה", "")],
    ),
)
