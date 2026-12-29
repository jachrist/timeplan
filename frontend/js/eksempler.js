/** Eksemplene som vises når ressurser skal importeres. Testene i api/ importerer dem, så de alltid stemmer. */
export const EKSEMPLER = {
    romtyper: 'Navn;Åpen for vanlige timer\nGymsal;Nei\nNaturfagrom;Ja',
    rom: 'Navn;Plasser;Romtype;I bruk\n101;30;;Ja\nSal 1;60;Gymsal;Ja',
    fag: 'Navn;Romtype\nMatematikk;\nKroppsøving;Gymsal',
    klasser: 'Navn;Elever;Fag\n10A;27;Matematikk, Kroppsøving\n10B;25;Matematikk, Kroppsøving',
    laerere: 'Navn;Høyeste antall timer;Kan ikke\nLærer 1;20;\nLærer 2;16;Fredag, Mandag 2',
    undervisning: 'Undervisning;Klasse;Fag;Timer;Lærer;Romtype\n10. trinn;10A;Matematikk;4;Lærer 1;\n10. trinn;10B;Matematikk;4;Lærer 2;\n10. trinn;10A, 10B;Kroppsøving;2;Lærer 1, Lærer 2;'
};
