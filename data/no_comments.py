import io
import os
import re
import sys
import tokenize
from pathlib import Path

SILENCING = re.compile(r"noqa|type:\s*ignore|ruff:|pyright:|fmt:")
ADVICE = (
    "comments are not allowed. Say it in the code instead, with a clearer name or a test."
    " Record a known shortcut as a Linear ticket."
)
SILENCING_ADVICE = (
    "lint-silencing comments are not allowed. Fix the code, or switch the rule off for the"
    " whole file in per-file-ignores in data/pyproject.toml."
)


def find_comments(path: str, source: str) -> list[str]:
    return [
        f"{path}:{token.start[0]}: {SILENCING_ADVICE if SILENCING.search(token.string) else ADVICE}"
        for token in tokenize.generate_tokens(io.StringIO(source).readline)
        if token.type == tokenize.COMMENT
        and not (token.start[0] == 1 and token.string.startswith("#!"))
    ]


def main(paths: list[str]) -> int:
    problems = [
        problem
        for path in paths
        for problem in find_comments(path, Path(path).read_text(encoding="utf-8"))
    ]
    if problems:
        print("\n".join(problems), file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    here = Path(__file__).parent
    sys.exit(main(sys.argv[1:] or sorted(os.path.relpath(path) for path in here.glob("*.py"))))
