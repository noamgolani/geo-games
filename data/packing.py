import itertools

UNITS = 10**5
FINE = 10
LAST_DIGITS = 81
MORE_DIGITS = 10
FIRST = ord("#")
BACKSLASH = ord("\\")


def pack_numbers(numbers: list[int]) -> str:
    text = []
    for number in [*numbers, sum(numbers)]:
        value = -2 * number - 1 if number < 0 else 2 * number
        digits = []
        while value >= LAST_DIGITS:
            value, digit = divmod(value - LAST_DIGITS, MORE_DIGITS)
            digits.append(LAST_DIGITS + digit)
        codes = [FIRST + digit for digit in [*digits, value]]
        text += [chr(code + (code >= BACKSLASH)) for code in codes]
    return "".join(text)


def unpack_numbers(text: str) -> list[int]:
    numbers, value, scale = [], 0, 1
    for code in map(ord, text):
        digit = code - (code > BACKSLASH) - FIRST
        value += digit * scale
        scale *= MORE_DIGITS
        if digit < LAST_DIGITS:
            numbers.append(-(value + 1) // 2 if value % 2 else value // 2)
            value, scale = 0, 1
    *numbers, total = numbers
    if sum(numbers) != total:
        message = "the numbers do not add up to the sum at the end"
        raise ValueError(message)
    return numbers


def pack_lines(lines: list) -> tuple[list[int], str, str]:
    counts, steps, rest = [], [], []
    lng = lat = 0
    for line in lines:
        fine = [[round(value * UNITS * FINE) for value in point] for point in line]
        surveyed = all(value % FINE == 0 for point in fine for value in point)
        counts.append(len(line) if surveyed else -len(line))
        east = north = 0
        for at, point in enumerate(fine):
            x, y = ((value + FINE // 2) // FINE for value in point)
            steps += [x - lng - east, y - lat - north]
            east, north = (x - lng, y - lat) if at else (0, 0)
            lng, lat = x, y
            if not surveyed:
                rest += [str((value + FINE // 2) % FINE) for value in point]
    return counts, pack_numbers(steps), "".join(rest)


def unpack_lines(counts: list[int], steps: str, rest: str = "") -> list:
    pairs = itertools.batched(unpack_numbers(steps), 2, strict=True)
    digits = itertools.batched((int(digit) - FINE // 2 for digit in rest), 2, strict=True)
    lines = []
    lng = lat = 0
    for count in counts:
        line = []
        east = north = 0
        for at, (x, y) in enumerate(itertools.islice(pairs, abs(count))):
            east, north = east + x, north + y
            lng, lat = lng + east, lat + north
            if at == 0:
                east = north = 0
            more_x, more_y = next(digits) if count < 0 else (0, 0)
            line.append(
                [(lng * FINE + more_x) / (UNITS * FINE), (lat * FINE + more_y) / (UNITS * FINE)]
            )
        lines.append(line)
    return lines
