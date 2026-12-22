"""Country of birth, for the fighters whose UFC.com cards show no flag.

The represented country comes only from official flags (scripts/sync-fighter-countries.py). UFC.com has none for many
fighters of past seasons, so their profile's place of birth gives the country instead, always marked with
countryBasis = «birthplace»: the site then says «País de nacimiento», and an official flag replaces it when it appears.
"""
CODES = {
    'Argentina': 'AR', 'Armenia': 'AM', 'Australia': 'AU', 'Austria': 'AT', 'Bahamas': 'BS', 'Belgium': 'BE', 'Bolivia': 'BO',
    'Bosnia & Herzegovina': 'BA', 'Brazil': 'BR', 'Bulgaria': 'BG', 'Cabo Verde': 'CV', 'Cameroon': 'CM', 'Canada': 'CA', 'Chile': 'CL',
    'China': 'CN', 'Colombia': 'CO', 'Costa Rica': 'CR', 'Croatia': 'HR', 'Cuba': 'CU', 'Czechia': 'CZ',
    'Democratic Republic of the Congo': 'CD', 'Denmark': 'DK', 'Dominican Republic': 'DO', 'Ecuador': 'EC', 'England': 'EN',
    'Finland': 'FI', 'France': 'FR', 'Georgia': 'GE', 'Germany': 'DE', 'Guam': 'GU', 'Hungary': 'HU', 'Iceland': 'IS', 'India': 'IN',
    'Iran': 'IR', 'Iraq': 'IQ', 'Ireland': 'IE', 'Israel': 'IL', 'Italy': 'IT', 'Jamaica': 'JM', 'Japan': 'JP', 'Jordan': 'JO',
    'Kazakhstan': 'KZ', 'Kyrgyzstan': 'KG', 'Lithuania': 'LT', 'Mexico': 'MX', 'Moldova': 'MD', 'Mongolia': 'MN', 'Morocco': 'MA',
    'Netherlands': 'NL', 'New Zealand': 'NZ', 'Nicaragua': 'NI', 'Nigeria': 'NG', 'North Macedonia': 'MK', 'Norway': 'NO', 'Panama': 'PA',
    'Paraguay': 'PY', 'Peru': 'PE', 'Philippines': 'PH', 'Poland': 'PL', 'Portugal': 'PT', 'Puerto Rico': 'PR', 'Romania': 'RO',
    'Russia': 'RU', 'Scotland': 'SC', 'Serbia': 'RS', 'Singapore': 'SG', 'Slovakia': 'SK', 'South Africa': 'ZA', 'South Korea': 'KR',
    'Spain': 'ES', 'Sweden': 'SE', 'Switzerland': 'CH', 'Syria': 'SY', 'Tajikistan': 'TJ', 'Thailand': 'TH', 'Türkiye': 'TR',
    'Ukraine': 'UA', 'United Kingdom': 'GB', 'United States': 'US', 'Uruguay': 'UY', 'Uzbekistan': 'UZ', 'Venezuela': 'VE',
    'Vietnam': 'VN', 'Wales': 'WL',
}


def fill(profile, today):
    """Gives a profile without a country the one it was born in. True when it did."""
    country = str(profile.get('birthplace') or '').split(',')[-1].strip()
    if profile.get('code') or country not in CODES:
        return False
    profile.update(code=CODES[country], country=country, countrySource=profile['source'], countryConsulted=today, countryBasis='birthplace')
    return True


def official(profile, flag):
    """The represented country (an official flag) replaces nothing at all or a country of birth, never another flag."""
    if not flag or (profile.get('code') and profile.get('countryBasis') != 'birthplace'):
        return False
    profile.update(flag)
    profile.pop('countryBasis', None)
    return True
