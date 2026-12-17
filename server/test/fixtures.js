// Small fixtures shaped like the real data.gov.my files.
import { buildRouteIndex } from '../src/staticGtfs.js';

export const rapidKlIndex = () => buildRouteIndex({
  routesTxt: [
    'route_id,agency_id,route_short_name,route_long_name,route_type,route_color,route_text_color',
    'U3000,rapidkl,300,Terminal Maluri ~ Lebuh Ampang,3,006CFF,FFFFFF',
    'B1000,rapidkl,SUNWAY LINE,BRT USJ 7 - BRT Setia Jaya,3,21618C,FFFFFF',
  ].join('\n'),
  tripsTxt: [
    'route_id,service_id,trip_id,shape_id,trip_headsign,direction_id',
    'U3000,weekday,weekday_U3000_1,shp_300_0,Lebuh Ampang,0',
    'U3000,weekday,weekday_U3000_2,shp_300_1,Terminal Maluri,1',
  ].join('\n'),
  shapesTxt: [
    'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence',
    'shp_300_0,3.1300001,101.7200001,2',
    'shp_300_0,3.1200001,101.7100001,1',
    'shp_300_1,3.1400000,101.7300000,1',
    'shp_300_1,3.1500000,101.7400000,2',
  ].join('\n'),
});

export const feederIndex = () => buildRouteIndex({
  routesTxt: ['route_id,agency_id,route_short_name,route_long_name,route_type', '30000143,,,T117,3'].join('\n'),
  tripsTxt: [
    'route_id,service_id,trip_id,trip_headsign,direction_id,shape_id',
    '30000143,wk,a1,MRT Kwasa Damansara,0,s1',
    '30000143,wk,a2,MRT Kwasa Damansara,1,s1',
    '30000143,wk,a3,Kota Damansara,0,s1',
  ].join('\n'),
});

export const ktmbIndex = () => buildRouteIndex({
  routesTxt: [
    'agency_id,route_id,route_type,route_short_name,route_long_name,route_desc,route_url,route_color,route_text_color',
    'ktmb,ETS_1,2,ETS,KL Sentral - Butterworth,,,7A1F8E,FFFFFF',
  ].join('\n'),
  tripsTxt: ['route_id,service_id,trip_id', 'ETS_1,daily,9225'].join('\n'),
});

export const NOW = 1_797_488_400;

export const vehicle = ({ id = 'WVJ8227', routeId, tripId, lat = 3.1998, lon = 101.7591, bearing = 171, speed = 37.04, ts = NOW - 20 } = {}) => ({
  id: '0',
  vehicle: {
    trip: { routeId, tripId },
    position: { latitude: lat, longitude: lon, bearing, speed },
    timestamp: ts,
    vehicle: { id, licensePlate: id },
  },
});

export const message = (entity, timestamp = NOW) => ({ header: { timestamp }, entity });
