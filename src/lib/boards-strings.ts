export const contact = 'address-not-chosen@example.invalid';

export const he = {
	title: 'הלוחות שלי',
	close: 'סגירה',
	start: 'לוח חדש',
	retry: 'ניסיון נוסף',
	there: 'פתיחת rehov.app',
	thisBoardThere: 'פתיחת הלוח ב-rehov.app',
	bring: 'העברת המשחק לשם',
	invited: 'קיבלתם קישור ללוח? פתחו אותו כדי להצטרף.',
	joined: 'הצטרפתם ללוח.',
	nickname: 'הכינוי שלכם',
	longest: 'עד 20 תווים',
	members: (count: number) => (count === 1 ? 'בלוח הזה משתתף אחד.' : `בלוח הזה ${count} משתתפים.`),
	enter: { start: 'יצירת הלוח', join: 'הצטרפות' },
	send: 'שליחת הקישור',
	copy: 'העתקת הקישור',
	copied: 'הקישור הועתק.',
	blocked: 'הדפדפן חסם את הפעולה. נסו שוב.',
	keep: 'מה אנחנו שומרים',
	kept: [
		'את הכינוי, את התוצאה ומתי נשלחה, ואת היום האחרון שבו פתחתם לוח, עם קוד אקראי למכשיר הזה. בלי אימייל, בלי מיקום ובלי רשימת הרחובות שלכם.',
		'כדי למנוע ניצול לרעה, כשפותחים לוח או מצטרפים אליו אנחנו שומרים גם קוד שנוצר מכתובת הרשת שלכם, ומוחקים אותו למחרת. את הכתובת עצמה אנחנו לא שומרים. חברת Cloudflare, שמפעילה את השרת שלנו, רואה את הכתובת שלכם כשאתם מתחברים.',
		`עזיבת לוח מוחקת את הכינוי שלכם בו, ועזיבת הלוח האחרון מוחקת גם את התוצאה. אם המכשיר אבד או שנתוני הדפדפן נמחקו, אי אפשר למחוק לבד: כתבו אל ${contact}.`,
		'אחרי 6 חודשים בלי תוצאה חדשה ובלי פתיחת לוח אנחנו מוחקים בעצמנו. גיבויים נשמרים עוד 7 ימים.'
	],
	titles: {
		start: 'לוח חדש',
		join: 'הצטרפות ללוח',
		ready: 'הלוח מוכן',
		full: 'הלוח מלא',
		gone: 'הצטרפות ללוח',
		cut: 'הצטרפות ללוח',
		version: 'הצטרפות ללוח'
	},
	lines: {
		list: 'אין לכם עדיין לוח. פתחו לוח, שלחו את הקישור לחברים, וראו מי מכיר יותר רחובות.',
		loading: 'טוענים את הלוחות',
		start:
			'כל מי שיש לו את הקישור יכול לראות את הלוח: את הכינוי שלכם, את התוצאה ואת היום האחרון ששיחקתם. התוצאה נשלחת בזמן המשחק. עדיף לא לכתוב שם מלא.',
		ready: 'שלחו את הקישור לחברים. כל מי שיש לו את הקישור יכול לראות את הלוח ולהצטרף אליו.',
		full: 'בלוח הזה כבר יש 50 משתתפים. אפשר להצטרף אם מישהו עוזב, או לפתוח לוח חדש.',
		gone: 'הלוח הזה כבר לא קיים.',
		cut: 'הקישור פגום או חלקי. העתיקו אותו שוב.',
		version: 'הקישור נוצר בגרסה אחרת של המשחק. טענו את הדף מחדש ופתחו אותו שוב.',
		elsewhere: 'לוחות חברים נמצאים רק ב-rehov.app.',
		unreachable: 'אי אפשר להגיע ללוחות כרגע. נסו שוב עוד רגע. המשחק שלכם שמור כאן.',
		offline: 'אין חיבור לאינטרנט, ולכן אי אפשר להגיע ללוחות. המשחק ממשיך ושמור כאן.',
		busy: 'נסו שוב עוד רגע.',
		again: 'נסו שוב עוד רגע.',
		storage: 'הדפדפן לא שומר נתונים של האתר הזה, ובלי זה אי אפשר להשתתף בלוח.',
		nickname: "עד 20 תווים: אותיות בעברית או באנגלית, רווח, מקף, גרש ישר (') ועד 4 ספרות.",
		taken: 'הכינוי הזה כבר תפוס בלוח',
		boards: 'אפשר להשתתף בעד 10 לוחות, וכבר הגעתם ל-10.',
		day: 'יותר מדי הצטרפויות היום. נסו שוב מחר.',
		network: 'יותר מדי הצטרפויות מהרשת הזאת היום. נסו שוב מחר.'
	}
};

export const en: typeof he = {
	title: 'My boards',
	close: 'Close',
	start: 'New board',
	retry: 'Try again',
	there: 'Open rehov.app',
	thisBoardThere: 'Open the board on rehov.app',
	bring: 'Take my game there',
	invited: 'Got a link to a board? Open it to join.',
	joined: 'You joined the board.',
	nickname: 'Your nickname',
	longest: 'Up to 20 characters',
	members: (count) =>
		count === 1 ? 'This board has 1 member.' : `This board has ${count} members.`,
	enter: { start: 'Create the board', join: 'Join' },
	send: 'Send the link',
	copy: 'Copy the link',
	copied: 'Link copied.',
	blocked: 'The browser blocked that. Try again.',
	keep: 'What we keep',
	kept: [
		'Your nickname, your score and when it was sent, and the last day you opened a board, with a random code for this device. No email, no location, no list of your streets.',
		'To stop abuse, when you start or join a board we also keep a code made from your network address, and delete it the next day. We never keep the address itself. Cloudflare, which runs our server, sees your address when you connect.',
		`Leaving a board deletes your nickname there, and leaving your last one deletes your score too. If you lose this device or clear your browser, you can't delete your row yourself: write to ${contact}.`,
		'After 6 months without a new score or opening a board, we delete it for you. Backups last 7 more days.'
	],
	titles: {
		start: 'New board',
		join: 'Join a board',
		ready: 'Your board is ready',
		full: 'This board is full',
		gone: 'Join a board',
		cut: 'Join a board',
		version: 'Join a board'
	},
	lines: {
		list: 'You have no board yet. Start one, send the link to friends, and see who knows more streets.',
		loading: 'Loading your boards',
		start:
			"Anyone with the link can see this board: your nickname, your score and the last day you played. Your score is sent while you play. Don't use your full name.",
		ready: 'Send the link to friends. Anyone with the link can see the board and join it.',
		full: 'This board already has 50 members. You can join if someone leaves, or start a new board.',
		gone: 'This board no longer exists.',
		cut: 'This link is damaged or cut. Copy it again.',
		version:
			'This link was made in another version of the game. Reload the page and open it again.',
		elsewhere: 'Friends boards are only on rehov.app.',
		unreachable: "Boards can't be reached. Try again in a moment. Your game is saved here.",
		offline: "You are offline, so boards can't be reached. Your game goes on and is saved here.",
		busy: 'Try again in a moment.',
		again: 'Try again in a moment.',
		storage: 'This browser does not save data for this site, and boards need that.',
		nickname:
			"Up to 20 characters: Hebrew or English letters, spaces, hyphens, straight apostrophes (') and up to 4 digits.",
		taken: 'That name is taken on this board',
		boards: 'You can be in up to 10 boards, and you already are.',
		day: 'Too many joins today. Try again tomorrow.',
		network: 'Too many joins from this network today. Try again tomorrow.'
	}
};
