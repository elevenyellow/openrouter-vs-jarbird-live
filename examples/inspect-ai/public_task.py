"""Two synthetic samples with local scoring, no tools and no model grader."""

from inspect_ai import Task, task
from inspect_ai.dataset import Sample
from inspect_ai.scorer import match
from inspect_ai.solver import generate


@task
def arithmetic():
    return Task(
        dataset=[
            Sample(input="Reply with just the number. What is 17 + 25?", target="42"),
            Sample(input="Reply with just the number. What is 13 * 9?", target="117"),
        ],
        solver=generate(),
        scorer=match(location="exact"),
    )
