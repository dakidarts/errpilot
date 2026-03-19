from errpilot.ci import build_annotation


def test_build_annotation_encodes_and_uses_comma_separated_props():
    line = build_annotation(
        level="error",
        message="Bad % line\nNext",
        file="src/app.js",
        line=10,
        col=2,
    )
    assert line == "::error file=src/app.js,line=10,col=2::Bad %25 line%0ANext"
