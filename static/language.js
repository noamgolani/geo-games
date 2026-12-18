{
	let saved = null;
	let note = null;
	try {
		saved = localStorage.getItem('language');
		note = localStorage.getItem('note');
	} catch {}
	const preferred = navigator.languages
		.map((tag) => tag.toLowerCase().split('-')[0])
		.find((code) => ['he', 'iw', 'en'].includes(code));
	const language =
		saved === 'he' || saved === 'en'
			? saved
			: preferred === 'he' || preferred === 'iw'
				? 'he'
				: 'en';
	document.documentElement.lang = language;
	document.documentElement.dir = language === 'he' ? 'rtl' : 'ltr';
	if (note === 'dismissed') document.documentElement.dataset.note = 'dismissed';
}
