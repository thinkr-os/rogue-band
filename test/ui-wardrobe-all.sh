# sh test/ui-wardrobe-all.sh 1512x982   every state of the wardrobe at one size, see ui-wardrobe-shots.mjs
W='rich=1&heist=old&screen=wardrobe'
exec node test/ui-wardrobe-shots.mjs "$1" \
 "on?$W&cash=1000&fake=1" "yours?$W&cash=1000&fake=1&own=body:vane.surgeon::await go('down');" "poor?$W&cash=1000&fake=1::await go('down','down');" "buy?$W&fake=1&cash=9000::await go('down','down','confirm');" \
 "locked?songs=60&heist=old&screen=wardrobe&p={\"who\":\"stitch\"}&fake=1::await go('down');" "deed?songs=60&heist=old&screen=wardrobe&p={\"who\":\"hollow\"}&fake=1::await go('alt2','down','down');" "extras?$W&cash=1000&fake=1&unseen=1&own=extra:ruff,extra:gull::await go('alt2','alt2','down','down','down');" \
 "colours?$W&cash=1000&fake=1&own=all::await go('alt1','alt1');for(let i=0;i<9;i++)await go('down');" "patterns?$W&cash=1000&fake=1&own=all&wear={\"vane\":{\"dye\":\"harbour\"}}::await go('alt1');for(let i=0;i<3;i++)await go('down');" "usual?$W&cash=1000&fake=1&own=all&wear={\"vane\":{\"dye\":\"harbour\"}}::await go('up','confirm');" \
 "printed?$W&cash=1000&own=all&wear={\"boiler\":{\"dye\":\"mustard\",\"pattern\":\"tartan\"}}&p={\"who\":\"boiler\"}" "stranger?songs=60&heist=old&screen=wardrobe&p={\"who\":\"gorehorn\"}&fake=1" \
 "shop?rich=1&heist=old&screen=shop&fake=1::await go('alt1','down');" "villain?rich=1&heist=old&screen=shop" "hub?rich=1&heist=old&screen=heist::await go('down');" "people?rich=1&heist=old&screen=heist::await go('down','confirm');" "crew?people=2::await go('confirm');" "back?people=2::await go('confirm','down','alt3','back');"
