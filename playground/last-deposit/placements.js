// Surveyed in room coordinates. Positions are contact points on the floor or work surface.
const side=Math.PI/2;
export const decor={
  garage:[
    ['old_drill_press',-4.81,1.357,-1.21,1.12,1.03],
    ['metal_tool_chest',-4.81,1.357,.53,1.58,1.09],
    ['metal_toolbox',-.21,1.006,-3.63,.08,1.64],
    ['bench_vice_01',.89,1.006,-3.27,.14,1.22],
    ['portable_welding_cart',-2.315,.014,-2.31,-.41,1.11],
    ['tool_cart',-3.32,.015,.75,.89,1.11],
    ['metal_jerrycan_green',-3.43,1.075,.89,.81,.97],
    ['rusted_wheel_rim_01',-3.18,1.081,.415,.64,.97,side],
    ['garden_hose_wall_mounted_01',-5.827,1.04,-3.55,side,1.5],
    ['ladder_sectioned_01',-5.53,.008,-4.36,.99,1.18,-.17],
    ['korean_fire_extinguisher_01',2.095,.011,1.882,-.4,1.14],
    ['hand_truck',4.848,.028,4.241,-.9,1.05],
    ['plastic_crate_01',-3.008,.009,3.41,-.37,1.57],
    ['metal_jerrycan_green',-2.724,.012,3.96,.36,1.04],
    ['worn_metal_rack',-3.647,.022,-4.969,.07,1.13],
    ['metal_jerrycan_green',-3.548,1.106,-4.958,.07,.81],
    ['metal_toolbox',-3.784,.54,-4.974,-.02,.87],
    ['cardboard_box_01',-3.779,1.608,-4.918,-.186,.88],
  ],
  home:[
    ['potted_plant_02',-3.503,.01,-2.104,.54,1.57],
    ['potted_plant_02',3.55,.01,-4.22,-1.168,1.64],
    ['potted_plant_04',3.125,.79,2.183,-.537,1.31],
    ['wooden_stool_01',-1.376,.01,-3.425,.45,.944],
    ['cardboard_box_01',-2.023,.012,3.515,-.32,1.26],
    ['hand_truck',-3.631,.012,1.663,.968,1.07],
    ['cardboard_box_01',2.51,.015,-.148,.2,1.36],
    ['potted_plant_04',-3.509,.621,.335,-.128,.882]
  ]
};
for(let j=0;j<3;j++){
  for(let i=0;i<3+j%2;i++)decor.garage.push(['old_tyre',-4.9+j*.87+.013*Math.sin(i*7),.006+i*.191,-3.29+.02*Math.cos(i),i*.8+j,1.17,side]);
}
decor.garage.push(['old_tyre',-3.841,.014,-2.573,.47,1.211,-.24]);
