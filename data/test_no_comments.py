from pathlib import Path

import pytest

from no_comments import ADVICE, SILENCING_ADVICE, find_comments, main


def test_names_the_file_and_line_of_every_comment() -> None:
    source = 'x = "# not a comment"  # why\n# alone\ny = """\n# in a string\n"""\n'
    assert find_comments("a.py", source) == [f"a.py:1: {ADVICE}", f"a.py:2: {ADVICE}"]


def test_tells_the_author_how_to_replace_lint_silencing_comments() -> None:
    source = "import os  # noqa: F401\nx: int = os.sep  # type: ignore\n"
    assert find_comments("a.py", source) == [
        f"a.py:1: {SILENCING_ADVICE}",
        f"a.py:2: {SILENCING_ADVICE}",
    ]


def test_allows_a_shebang_only_on_the_first_line() -> None:
    source = "#!/usr/bin/env python3\nx = 1\n#!/usr/bin/env python3\n"
    assert find_comments("a.py", source) == [f"a.py:3: {ADVICE}"]


def test_fails_when_a_file_has_a_comment(tmp_path: Path, capsys: pytest.CaptureFixture) -> None:
    clean = tmp_path / "clean.py"
    clean.write_text("x = 1\n")
    commented = tmp_path / "commented.py"
    commented.write_text("x = 1  # why\n")
    assert main([str(clean)]) == 0
    assert main([str(clean), str(commented)]) == 1
    assert capsys.readouterr().err == f"{commented}:1: {ADVICE}\n"
