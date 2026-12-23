"""Fighters who share their official name, told apart by the division of the bout.

UFC.com calls both simply «Bruno Silva»: «Bulldog» (flyweight, /athlete/bruno-silva) and «Blindado» (middleweight,
/athlete/bruno-silva-blindado). CageInfo links bouts to profiles by name, so the second one carries his nickname.
His profile keeps UFC.com's name in officialName, which the record and photo updates accept.

UFC.com also mislabels Mirsad Bektic's featherweight opponent of 27 January 2018 (Charlotte) as «Гловер Тейшейра», Glover
Teixeira in Russian, a light heavyweight. He was Godofredo Pepey (Cage Side Press, ESPN).
"""
NAMESAKES = {
    ('Bruno Silva', 'Middleweight Bout'): 'Bruno Blindado Silva',
    ('Гловер Тейшейра', 'Featherweight Bout'): 'Godofredo Pepey',
}


def tell_apart(name, division):
    """The name CageInfo uses for this fighter in a bout of that division."""
    return NAMESAKES.get((name, division), name)
