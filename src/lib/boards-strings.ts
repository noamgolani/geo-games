export const contact = 'address-not-chosen@example.invalid';
export const emailDeletion = 'not chosen' as 'not chosen' | 'refused' | 'on request';

const onRequest = emailDeletion === 'on request';

export const he = {
	close: 'סגירה',
	start: 'לוח חדש',
	retry: 'ניסיון נוסף',
	reload: 'טעינה מחדש',
	there: 'פתיחת rehov.app',
	thisBoardThere: 'פתיחת הלוח ב-rehov.app',
	bring: 'העברת המשחק לשם',
	invited: 'קיבלתם קישור ללוח? פתחו אותו כדי להצטרף.',
	joined: 'הצטרפתם ללוח.',
	lost: 'לא הגיעה תשובה. אם הלוח נוצר, הוא מופיע כאן. אם לא, נסו שוב.',
	nickname: 'הכינוי שלכם',
	longest: 'עד 20 תווים',
	toBoard: 'אל הלוח',
	opening: 'טוענים את הלוח',
	refresh: 'רענון',
	place: 'מקום',
	name: 'כינוי',
	changed: 'התוצאה השתנתה',
	normal: 'רגיל',
	rest: 'רחובות · %',
	you: 'אתם',
	none: 'אין תוצאה',
	report: 'לדיווח על כינוי: ',
	leave: {
		open: 'עזיבת הלוח',
		title: 'לעזוב את הלוח?',
		line: 'הכינוי שלכם יימחק מהלוח. אם זה הלוח האחרון שלכם, גם התוצאה תימחק מהשרת. המשחק במכשיר הזה לא ישתנה.',
		yes: 'לעזוב',
		done: 'עזבתם את הלוח.'
	},
	erase: {
		open: 'מחיקת הנתונים שלי',
		title: 'למחוק את הנתונים שלכם?',
		line: 'תוסרו מכל הלוחות, והכינוי והתוצאה שלכם יימחקו מהשרת. אי אפשר לבטל את המחיקה. המשחק במכשיר הזה לא ישתנה.',
		yes: 'למחוק',
		done: 'הכינוי והתוצאה שלכם נמחקו.'
	},
	members: (count: number) => (count === 1 ? 'בלוח הזה משתתף אחד.' : `בלוח הזה ${count} משתתפים.`),
	enter: { start: 'יצירת הלוח', join: 'הצטרפות' },
	send: 'שליחת הקישור',
	copy: 'העתקת הקישור',
	copied: 'הקישור הועתק.',
	blocked: 'הדפדפן חסם את הפעולה. נסו שוב.',
	keep: 'מה אנחנו שומרים',
	kept: [
		'את הכינוי שלכם, וגם צורה פשוטה שלו כדי לזהות כפילויות.\nאת התוצאה ומתי השתנתה לאחרונה.\nבאילו לוחות אתם משתתפים, ואילו מהם יצרתם.\nאת היום האחרון שבו יצרתם לוח, הצטרפתם ללוח, נכנסתם ללוח או שלחתם תוצאה.\nבלי אימייל, בלי מיקום ובלי רשימת הרחובות שלכם.',
		'בדפדפן הזה שמור קוד סודי שמראה שהנתונים הם שלכם. אצלנו נשמר רק עותק מעורבל שלו.',
		'כדי למנוע ניצול לרעה אנחנו שומרים גם קוד שנוצר מכתובת הרשת שלכם, וכמה פעמים השתמשו בו באותו יום כדי ליצור לוח או להצטרף ללוח. שניהם נמחקים אחרי אותו יום, בפעם הבאה שמישהו יוצר לוח, מצטרף ללוח או נכנס אליו. את הכתובת עצמה אנחנו לא שומרים. חברת Cloudflare, שמפעילה את השרת שלנו, רואה אותה כשאתם מתחברים.',
		'אם במשך 6 חודשים לא תיצרו לוח, לא תצטרפו ללוח, לא תיכנסו ללוח ולא תשלחו תוצאה, הנתונים שלכם יימחקו בפעם הבאה שמישהו יוצר לוח, מצטרף ללוח או נכנס אליו.',
		`עזיבת לוח מוחקת את הכינוי שלכם בו. ״מחיקת הנתונים שלי״ מסירה אתכם מכל הלוחות ומוחקת את הכינוי ואת התוצאה שלכם. היא פועלת רק בדפדפן הזה. ${
			onRequest
				? 'אם המכשיר יאבד או שנתוני הדפדפן יימחקו, אפשר לבקש מאיתנו באימייל למחוק. בלי בקשה, הנתונים יישארו עד שיעברו 6 החודשים.'
				: 'אם המכשיר יאבד או שנתוני הדפדפן יימחקו, לא נוכל לבדוק אילו נתונים הם שלכם, ולכן הם יישארו עד שיעברו 6 החודשים.'
		}`,
		'נתונים שנמחקו נשארים בגיבויים עד 7 ימים נוספים.',
		onRequest
			? `כדי שנמחק את הנתונים שלכם, כתבו לנו את הכינוי שלכם ואת הקישור לכל לוח שאתם משתתפים בו. נמחק את הכינוי מהלוחות האלה, ואם לא תישארו באף לוח, גם את התוצאה. בקשות ושאלות: ${contact}`
			: `אי אפשר למחוק נתונים באימייל. שאלות: ${contact}`
	],
	titles: {
		list: 'הלוחות שלי',
		start: 'לוח חדש',
		join: 'הצטרפות ללוח',
		ready: 'הלוח מוכן',
		full: 'הלוח מלא',
		cut: 'הצטרפות ללוח',
		version: 'הצטרפות ללוח'
	},
	lines: {
		list: 'אין לכם עדיין לוח. פתחו לוח, שלחו את הקישור לחברים, וראו מי מכיר יותר רחובות.',
		loading: 'טוענים את הלוחות',
		start:
			'כל מי שיש לו את הקישור יכול להצטרף ללוח ולראות את הכינוי שלכם, את התוצאה ואת היום שבו היא השתנתה לאחרונה. התוצאה נשלחת כשיוצרים לוח או מצטרפים ללוח, וגם בזמן המשחק. אל תכתבו את השם המלא שלכם.',
		ready: 'שלחו את הקישור לחברים. כל מי שיש לו את הקישור יכול לראות את הלוח ולהצטרף אליו.',
		full: 'בלוח הזה כבר יש 50 משתתפים. אפשר להצטרף אם מישהו עוזב, או לפתוח לוח חדש.',
		gone: 'הלוח הזה כבר לא קיים.',
		cut: 'הקישור פגום או חלקי. בקשו שישלחו לכם אותו שוב.',
		version: 'הקישור נוצר בגרסה אחרת של המשחק. טענו את הדף מחדש ופתחו שוב את הקישור מההודעה.',
		elsewhere: 'לוחות חברים נמצאים רק ב-rehov.app.',
		unreachable: 'אי אפשר להגיע ללוחות כרגע. נסו שוב עוד רגע. המשחק שלכם שמור כאן.',
		offline: 'אין חיבור לאינטרנט, ולכן אי אפשר להגיע ללוחות. המשחק ממשיך ושמור כאן.',
		busy: 'הפעולה לא הצליחה. נסו שוב עוד רגע.',
		again: 'הפעולה לא הצליחה. נסו שוב עוד רגע.',
		storage: 'הדפדפן לא שומר נתונים של האתר הזה, ובלי זה אי אפשר להשתתף בלוח.',
		nickname: "עד 20 תווים: אותיות בעברית או באנגלית, רווח, מקף, גרש (') ועד 4 ספרות.",
		taken: 'הכינוי הזה כבר תפוס בלוח',
		boards: 'אפשר להשתתף בעד 10 לוחות, וכבר הגעתם ל-10. כדי להצטרף לעוד אחד, עזבו לוח.',
		day: 'הגענו למכסת ההצטרפויות להיום. נסו שוב מחר.',
		network: 'יותר מדי הצטרפויות מהרשת הזאת היום. נסו שוב מחר.'
	}
};

export const en: typeof he = {
	close: 'Close',
	start: 'New board',
	retry: 'Try again',
	reload: 'Reload',
	there: 'Open rehov.app',
	thisBoardThere: 'Open the board on rehov.app',
	bring: 'Take my game there',
	invited: 'Got a link to a board? Open it to join.',
	joined: 'You joined the board.',
	lost: 'No answer came back. If your board was started, it is here. If not, try again.',
	nickname: 'Your nickname',
	longest: 'Up to 20 characters',
	toBoard: 'To the board',
	opening: 'Loading the board',
	refresh: 'Refresh',
	place: 'Place',
	name: 'Nickname',
	changed: 'Score changed',
	normal: 'Normal',
	rest: 'streets · %',
	you: 'you',
	none: 'No score',
	report: 'To report a nickname: ',
	leave: {
		open: 'Leave this board',
		title: 'Leave this board?',
		line: 'Your nickname will be deleted from the board. If this is your last board, your score will also be deleted from the server. The game on this device will not change.',
		yes: 'Leave',
		done: 'You left the board.'
	},
	erase: {
		open: 'Delete my data',
		title: 'Delete your data?',
		line: "You will be removed from all boards, and your nickname and score will be deleted from the server. This can't be undone. The game on this device will not change.",
		yes: 'Delete',
		done: 'Your nickname and score were deleted.'
	},
	members: (count) =>
		count === 1 ? 'This board has 1 member.' : `This board has ${count} members.`,
	enter: { start: 'Start the board', join: 'Join' },
	send: 'Send link',
	copy: 'Copy link',
	copied: 'Link copied.',
	blocked: 'The browser blocked that. Try again.',
	keep: 'What we keep',
	kept: [
		'Your nickname, also in a simplified form to spot duplicates.\nYour score and when it last changed.\nWhich boards you are in, and which you started.\nThe last day you started, joined or opened a board, or sent a score.\nNo email, no location, no list of your streets.',
		'This browser holds a secret code that shows the data is yours. We keep only a scrambled copy of it.',
		'To stop abuse, we also keep a code made from your network address, and how many times it was used to start or join a board that day. Both are deleted after that day, the next time anyone starts, joins or opens a board. We do not store the address itself. Cloudflare, which runs our server, sees it when you connect.',
		"If you don't start, join or open a board or send a score for 6 months, your data is deleted the next time anyone starts, joins or opens a board.",
		`Leaving a board deletes your nickname there. “Delete my data” removes you from all boards and deletes your nickname and score. It works only in this browser. ${
			onRequest
				? "If you lose the device or clear the browser's data, you can ask us by email to delete it. If you don't, it stays until the 6 months pass."
				: "If you lose the device or clear the browser's data, we can't check which data is yours, so it stays until the 6 months pass."
		}`,
		'Deleted data stays in backups for up to 7 more days.',
		onRequest
			? `To have your data deleted, write to us with your nickname and the link to each board you are in. We delete your nickname from those boards, and your score too if you are then in no board. Requests and questions: ${contact}`
			: `We can't delete data by email. Questions: ${contact}`
	],
	titles: {
		list: 'My boards',
		start: 'New board',
		join: 'Join a board',
		ready: 'Your board is ready',
		full: 'This board is full',
		cut: 'Join a board',
		version: 'Join a board'
	},
	lines: {
		list: 'You have no board yet. Start one, send the link to friends, and see who knows more streets.',
		loading: 'Loading your boards',
		start:
			"Anyone with the link can join this board and see your nickname, your score and the day it last changed. Your score is sent when you start or join, and while you play. Don't use your full name.",
		ready: 'Send the link to friends. Anyone with the link can see the board and join it.',
		full: 'This board already has 50 members. You can join if someone leaves, or start a new board.',
		gone: 'This board no longer exists.',
		cut: 'This link is damaged or incomplete. Ask your friend to send it again.',
		version:
			'This link was made in another version of the game. Reload the page and open the link from your message again.',
		elsewhere: 'Friends boards are only on rehov.app.',
		unreachable: "Boards can't be reached. Try again in a moment. Your game is saved here.",
		offline: "You are offline, so boards can't be reached. Your game goes on and is saved here.",
		busy: "That didn't work. Try again in a moment.",
		again: "That didn't work. Try again in a moment.",
		storage: "This browser doesn't save data for this site, and boards need that.",
		nickname:
			"Up to 20 characters: Hebrew or English letters, spaces, hyphens, apostrophes (') and up to 4 digits.",
		taken: 'That nickname is taken',
		boards: 'You are in 10 boards, the most allowed. Leave one first.',
		day: 'No more players can start or join a board today. Try again tomorrow.',
		network: 'No more players on this network can start or join a board today. Try again tomorrow.'
	}
};
