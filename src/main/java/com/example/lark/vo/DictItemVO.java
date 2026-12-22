package com.example.lark.vo;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 字典项：value 存库、label 给人看、tone 前端扣徽标样式。
 * 用类而不是 Map，Swagger / 前端 TS 接口都能直接生成类型。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class DictItemVO {

    private String value;
    private String label;
    private String tone;
}
