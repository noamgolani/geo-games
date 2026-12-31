import pytest

from packing import pack_lines, pack_numbers, unpack_lines, unpack_numbers


def test_numbers_of_any_size_and_sign_come_back_from_text_json_need_not_escape() -> None:
    numbers = [*range(-3000, 3000), 3476741, -3476741]
    text = pack_numbers(numbers)
    assert unpack_numbers(text) == numbers
    assert text.isascii()
    assert text.isprintable()
    assert not set(text) & {'"', "\\"}


def test_a_text_that_was_cut_is_refused() -> None:
    text = pack_numbers([*range(1, 100)])
    with pytest.raises(ValueError, match="do not add up"):
        unpack_numbers(text[:50])


def test_only_a_line_with_a_sixth_decimal_stores_that_decimal() -> None:
    surveyed = [[34.76741, 32.05962], [34.7675, 32.0596], [34.76759, 32.05958]]
    drawn = [[34.76759, 32.05958], [34.767595, 32.059576], [34.767604, 32.05957]]
    points, steps, rest = pack_lines([surveyed, drawn])
    assert points == [3, -3]
    assert unpack_numbers(rest) == [0, -54, 40]
    assert unpack_lines(points, steps, rest) == [surveyed, drawn]
