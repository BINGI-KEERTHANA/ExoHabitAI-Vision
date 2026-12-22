"""Legacy compatibility guard. The historic pickle is preserved but never executed."""
def load_model():
    raise RuntimeError("Legacy habitability model retired; use exohabit.science.screen.")
