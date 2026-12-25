from pipeline import part_names as p
from pipeline import texts


def names(id_, *chapters, **more):
    return p.all_names(id_, [(n, k, t, 1) for n, (k, t) in enumerate(chapters, 1)], **more)


def test_a_name_in_the_file_comes_first_and_is_cleaned():
    assert names("bib/cmt/barnes", ("gen037", "by Albert Barnes: Genesis: Genesis Chapter 37"), ("gen038", "Genesis Chapter 38"), ("gen038.2", "")) == [
        "Genesis Chapter 37", "Genesis Chapter 38", "Genesis Chapter 38, part 2"]
    assert p.tidy("The <I>K</I>ien Hexagram") == "The Kien Hexagram"


def test_a_name_given_by_hand_wins():
    assert names("kanripo/x", ("KR3c0004_001", ""), ("KR3c0004_002", ""), given={"KR3c0004_001": "Book 1: Reforming the Law 更法"}) == ["Book 1: Reforming the Law 更法", "Part 2"]


def test_codes_become_places():
    assert names("gretil/U", ("ChUp 1,1.1", ""), ("ChUp 1,1.2-3", "")) == ["Chapter 1, part 1, verse 1", "Chapter 1, part 1, verses 2-3"]
    assert names("corpusthomisticum/S", ("I q. 1", ""), ("II-II q. 23", "")) == ["First Part, question 1", "Second Part of the Second Part, question 23"]
    assert names("sefaria/Babylonian Talmud/Sukkah", ("2a", ""), ("2b", "")) == ["Folio 2a", "Folio 2b"]
    assert names("fort/damn", ("damn01", "1"), ("damn02", "2")) == ["Chapter 1", "Chapter 2"]
    assert names("ich/x", ("a01.", ""), ("a02.3", "")) == ["Part 1", "Part 2"]


def test_one_part_is_the_whole_text_and_words_before_the_first_heading_are_the_opening():
    assert names("marxists/x", ("1", "")) == ["The whole text"]
    assert names("gutenberg/x", ("1", ""), ("2", "CHAPTER I")) == ["Opening", "CHAPTER I"]


def test_a_reference_taken_for_a_number_goes_on_from_the_part_before():
    assert names("opengreekandlatin/x", ("5", ""), ("Gen", ""), ("Is", "")) == ["Part 5", "Part 5, continued", "Part 5, continued (2)"]


def test_tei_tells_the_kind_of_each_level(tmp_path):
    (tmp_path / "t.xml").write_text('<TEI><text><body><div type="textpart" subtype="book" n="2"><div type="textpart" subtype="chapter" n="34"><p>' + "word " * 500
                                    + '</p></div><div type="textpart" subtype="chapter" n="pr"><p>' + "word " * 500 + "</p></div></div></body></text></TEI>")
    _, chapters, *_, error, _ = texts.one(({"id": "perseus/x", "collection": "perseus", "file": "t.xml"}, str(tmp_path), None))
    assert not error and [c[1:3] for c in chapters] == [("2.34", "Book 2, chapter 34"), ("2.pr", "Book 2, preface")]
