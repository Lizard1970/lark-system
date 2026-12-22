package com.example.lark.vo;

import lombok.Data;

/** 转派下拉选项：只返回 id 和用户名，绝不把 password 带出去 */
@Data
public class HandlerVO {

    private Long id;
    private String username;
}
