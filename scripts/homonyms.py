"""Fighters who share their official name, told apart by the division of the bout.

UFC.com calls both simply «Bruno Silva»: «Bulldog» (flyweight, /athlete/bruno-silva) and «Blindado» (middleweight,
/athlete/bruno-silva-blindado). CageInfo links bouts to profiles by name, so the second one carries his nickname.
His profile keeps UFC.com's name in officialName, which the record and photo updates accept.
"""
NAMESAKES = {('Bruno Silva', 'Middleweight Bout'): 'Bruno Blindado Silva'}


def tell_apart(name, division):
    """The name CageInfo uses for this fighter in a bout of that division."""
    return NAMESAKES.get((name, division), name)
