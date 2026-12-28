-- Dec 28: more towns with a new official name (Government Gazette), first of all Bishop Limba (Adendorp), beside Graaff-Reinet.
-- Only adds. A town an admin has put on the list already, or taken off it, stays as it is.
begin;
insert into travel.town_names (map_name, name, old_name, lat, lon, also)
select v.name, v.name, v.old, v.lat, v.lon, v.also from (values
  (0, 'Bishop Limba', 'Adendorp', -32.3::float8, 24.55::float8, array['KwaMseki Bishop Limba']::text[]),
  (1, 'Xamdeboo', 'Aberdeen', -32.48::float8, 24.06::float8, '{}'::text[]),
  (2, 'KuGompo City', 'East London', -33.02::float8, 27.91::float8, '{}'::text[]),
  (3, 'Ekhephini', 'Barkly East', -30.97::float8, 27.6::float8, '{}'::text[]),
  (4, 'Nxuba', 'Cradock', -32.16::float8, 25.62::float8, '{}'::text[]),
  (5, 'KwaNojoli', 'Somerset East', -32.72::float8, 25.59::float8, '{}'::text[]),
  (6, 'KwaMaqoma', 'Fort Beaufort', -32.77::float8, 26.63::float8, '{}'::text[]),
  (7, 'Nqweba', 'Kirkwood', -33.4::float8, 25.44::float8, '{}'::text[]),
  (8, 'Nqanqarhu', 'Maclear', -31.07::float8, 28.35::float8, '{}'::text[]),
  (9, 'Khowa', 'Elliot', -31.33::float8, 27.85::float8, '{}'::text[]),
  (10, 'KwaBhaca', 'Mount Frere', -30.9::float8, 28.99::float8, '{}'::text[]),
  (11, 'MaXesibeni', 'Mount Ayliff', -30.81::float8, 29.37::float8, '{}'::text[]),
  (12, 'Cacadu', 'Lady Frere', -31.7::float8, 27.23::float8, '{}'::text[]),
  (13, 'Maletswai', 'Aliwal North', -30.69::float8, 26.71::float8, '{}'::text[]),
  (14, 'James Calata', 'Jamestown', -31.12::float8, 26.81::float8, '{}'::text[]),
  (15, 'Gxarha', 'Morgan''s Bay', -32.71::float8, 28.34::float8, array['Morgan Bay', 'Morgans Bay']::text[]),
  (16, 'uMnambithi', 'Ladysmith', -28.56::float8, 29.78::float8, '{}'::text[]),
  (17, 'Winnie Mandela', 'Brandfort', -28.7::float8, 26.46::float8, '{}'::text[]),
  (18, 'Hlohlolwane', 'Clocolan', -28.91::float8, 27.57::float8, '{}'::text[]),
  (19, 'Mamafubedu', 'Petrus Steyn', -27.65::float8, 28.13::float8, '{}'::text[]),
  (20, 'eManzana', 'Badplaas', -25.95::float8, 30.56::float8, '{}'::text[]),
  (21, 'Mogwadi', 'Dendron', -23.37::float8, 29.32::float8, '{}'::text[]),
  (22, 'Modjadjiskloof', 'Duiwelskloof', -23.69::float8, 30.14::float8, '{}'::text[])
) v(n, name, old, lat, lon, also)
where not exists (
  select 1 from travel.town_names t
  where (abs(t.lat - v.lat) < 0.03 and abs(t.lon - v.lon) < 0.03) -- the same place, whatever it is called
     or (abs(t.lat - v.lat) < 0.36 and abs(t.lon - v.lon) < 0.36
         and array[lower(t.map_name), lower(t.name), lower(t.old_name)] && array[lower(v.name), lower(v.old)])
)
order by v.n;
commit;
