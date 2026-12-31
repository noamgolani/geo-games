export const cityTotals = { streets: 2445, metres: 732_229 };

const mostDigits = 4;

export const nicknameOf = (typed: string): string | undefined => {
	const name = typed.normalize('NFKC').replaceAll(/ +/gu, ' ').replaceAll(/^ | $/gu, '');
	const digits = name.match(/\d/gu) ?? [];
	return /^[א-תA-Za-z\d '׳״-]{1,20}$/u.test(name) &&
		/[א-תA-Za-z]/u.test(name) &&
		digits.length <= mostDigits
		? name
		: undefined;
};

export const plainName = (nickname: string): string =>
	nickname.toLowerCase().replaceAll(/[^א-תa-z\d]/gu, '');
